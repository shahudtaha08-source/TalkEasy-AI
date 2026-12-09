import type { Express, Request, Response, NextFunction, RequestHandler } from "express";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import cookieParser from "cookie-parser";
import { db } from "./db";
import { users, passwordResetTokens } from "@shared/schema";
import { eq, sql, and, gt } from "drizzle-orm";
import { sendEmail, getEmailConfigStatus, buildPasswordResetEmail, maskEmail } from "./email";
import {
  forgotPasswordLimiter,
  verifyTokenLimiter,
  resetPasswordLimiter,
  loginLimiter,
  tryRateLimit,
} from "./rate-limit";
import { clientIp } from "./client-ip";

/** Generic response text used for every reset request to prevent account enumeration. */
const GENERIC_RESET_RESPONSE =
  "If an account exists with this email, a password reset link has been sent.";

function clientKey(req: Request): string {
  return clientIp(req);
}

/** Rate-limit store failures fail closed for auth endpoints. */
function rateLimitUnavailable(res: Response) {
  return res.status(503).json({
    message: "Service temporarily unavailable. Please try again later.",
  });
}

const JWT_SECRET = process.env.JWT_SECRET;
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET;

// Security check: fail fast if secrets are not configured in production
if (process.env.NODE_ENV === 'production' && (!JWT_SECRET || !JWT_REFRESH_SECRET)) {
  throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must be set in production');
}

// Fallback only for development - should never be used in production
const ACCESS_SECRET = JWT_SECRET || "dev-local-jwt-secret-change-this";
const REFRESH_SECRET = JWT_REFRESH_SECRET || "dev-local-refresh-secret-change-this";

const ACCESS_TOKEN_COOKIE = "talkeasy_access";
const REFRESH_TOKEN_COOKIE = "talkeasy_refresh";

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    claims: { sub: string };
  };
}

export function generateAccessToken(userId: string): string {
  return jwt.sign({ sub: userId }, ACCESS_SECRET, { expiresIn: "15m" });
}

export function generateRefreshToken(userId: string): string {
  return jwt.sign({ sub: userId }, REFRESH_SECRET, { expiresIn: "7d" });
}

export function verifyAccessToken(token: string): { sub: string } | null {
  try { return jwt.verify(token, ACCESS_SECRET) as { sub: string }; } catch { return null; }
}

export function verifyRefreshToken(token: string): { sub: string } | null {
  try { return jwt.verify(token, REFRESH_SECRET) as { sub: string }; } catch { return null; }
}

export const isAuthenticated: RequestHandler = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  const token = req.cookies?.[ACCESS_TOKEN_COOKIE] || req.headers.authorization?.replace("Bearer ", "");
  if (!token) return res.status(401).json({ message: "Unauthorized" });

  const payload = verifyAccessToken(token);
  if (!payload || !payload.sub) return res.status(401).json({ message: "Unauthorized" });

  req.user = { id: payload.sub, claims: { sub: payload.sub } };
  next();
};

export function setupLocalAuth(app: Express) {
  app.use(cookieParser());

  app.post("/api/auth/register", async (req: Request, res: Response) => {
    try {
      const { email, password, firstName, lastName, ageGroup, preferredLanguage } = req.body;
      const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

      if (!normalizedEmail || !password) return res.status(400).json({ message: "Email and password are required" });
      if (!firstName || !lastName) return res.status(400).json({ message: "First name and last name are required" });

      const existing = await db.select().from(users).where(sql`lower(${users.email}) = ${normalizedEmail}`);
      if (existing.length > 0) return res.status(409).json({ message: "User with this email already exists" });

      const passwordHash = await bcrypt.hash(password, 12);
      const [newUser] = await db.insert(users).values({
        email: normalizedEmail,
        username: normalizedEmail.split("@")[0],
        passwordHash,
        firstName,
        lastName,
        ageGroup: ageGroup || "Young Adult (20-35)",
        preferredLanguage: preferredLanguage || "English",
      }).returning();

      const accessToken = generateAccessToken(newUser.id);
      const refreshToken = generateRefreshToken(newUser.id);
      setAuthCookies(res, accessToken, refreshToken);

      const { passwordHash: _, ...userWithoutPassword } = newUser;
      return res.status(201).json(userWithoutPassword);
    } catch (error) {
      console.error("Registration error:", error);
      return res.status(500).json({ message: "Failed to register user" });
    }
  });

  app.post("/api/auth/login", async (req: Request, res: Response) => {
    try {
      // Accept both email and identifier for compatibility with saved/autofilled credentials.
      const rawIdentifier = req.body?.email ?? req.body?.identifier ?? req.body?.username;
      const password = typeof req.body?.password === "string" ? req.body.password : "";
      const identifier = typeof rawIdentifier === "string" ? rawIdentifier.trim() : "";

      if (!identifier || !password) return res.status(400).json({ message: "Email and password are required" });

      // Brute-force throttle: 10 attempts per 15 minutes per client. Keyed by
      // IP (not account) so an attacker cannot lock a known user out.
      const limitKey = `login:ip:${clientKey(req)}`;
      const limit = await tryRateLimit(loginLimiter, limitKey);
      if (!limit.ok) {
        console.error(`[rate-limit] login store unavailable (${limit.code}); failing closed`);
        return rateLimitUnavailable(res);
      }
      if (!limit.result.allowed) {
        res.setHeader("Retry-After", String(limit.result.retryAfterSeconds));
        return res.status(429).json({
          message: "Too many login attempts. Please try again later.",
          retryAfter: limit.result.retryAfterSeconds,
        });
      }

      const normalizedIdentifier = identifier.toLowerCase();
      const [user] = await db.select().from(users).where(
        sql`lower(${users.email}) = ${normalizedIdentifier} OR lower(${users.username}) = ${normalizedIdentifier}`
      );

      if (!user || !user.passwordHash) return res.status(401).json({ message: "Invalid email or password" });

      const validPassword = await bcrypt.compare(password, user.passwordHash);
      if (!validPassword) return res.status(401).json({ message: "Invalid email or password" });

      const accessToken = generateAccessToken(user.id);
      const refreshToken = generateRefreshToken(user.id);
      setAuthCookies(res, accessToken, refreshToken);

      // A successful sign-in clears the failed-attempt budget for this client.
      // A reset failure only leaves the (successful) client's counter intact;
      // it never weakens the limit, so it is logged rather than failing login.
      try {
        await loginLimiter.reset(limitKey);
      } catch {
        console.warn("[rate-limit] login counter reset failed");
      }

      const { passwordHash: _, ...userWithoutPassword } = user;
      return res.json(userWithoutPassword);
    } catch (error) {
      console.error("Login error:", error);
      return res.status(500).json({ message: "Failed to log in" });
    }
  });

  app.post("/api/auth/refresh", async (req: Request, res: Response) => {
    try {
      const refreshToken = req.cookies?.[REFRESH_TOKEN_COOKIE];
      if (!refreshToken) return res.status(401).json({ message: "No refresh token provided" });

      const payload = verifyRefreshToken(refreshToken);
      if (!payload || !payload.sub) return res.status(401).json({ message: "Invalid refresh token" });

      const [user] = await db.select().from(users).where(eq(users.id, payload.sub));
      if (!user) return res.status(401).json({ message: "User not found" });

      const newAccessToken = generateAccessToken(user.id);
      const newRefreshToken = generateRefreshToken(user.id);
      setAuthCookies(res, newAccessToken, newRefreshToken);

      const { passwordHash: _, ...userWithoutPassword } = user;
      return res.json(userWithoutPassword);
    } catch (error) {
      console.error("Refresh token error:", error);
      return res.status(500).json({ message: "Failed to refresh token" });
    }
  });

  const handleLogout = (_req: Request, res: Response) => {
    res.clearCookie(ACCESS_TOKEN_COOKIE, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/" });
    res.clearCookie(REFRESH_TOKEN_COOKIE, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/" });
    return res.json({ success: true, message: "Logged out successfully" });
  };

  app.post("/api/auth/logout", handleLogout);
  app.get("/api/auth/logout", (req, res) => handleLogout(req, res));
  app.get("/api/logout", (_req, res) => {
    res.clearCookie(ACCESS_TOKEN_COOKIE, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/" });
    res.clearCookie(REFRESH_TOKEN_COOKIE, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/" });
    return res.redirect("/");
  });

  app.get("/api/auth/user", isAuthenticated, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      if (!userId) return res.status(401).json({ message: "Unauthorized" });

      const [user] = await db.select().from(users).where(eq(users.id, userId));
      if (!user) return res.status(401).json({ message: "User not found" });

      const { passwordHash: _, ...userWithoutPassword } = user;
      return res.json(userWithoutPassword);
    } catch (error) {
      console.error("Auth user error:", error);
      return res.status(500).json({ message: "Failed to fetch user" });
    }
  });

  // Password reset request
  app.post("/api/auth/forgot-password", async (req: Request, res: Response) => {
    try {
      const { email } = req.body;
      if (!email) return res.status(400).json({ message: "Email is required" });

      const normalizedEmail = String(email).trim().toLowerCase();

      // Throttle by IP and by target email so the endpoint cannot be used for
      // mail-bombing or anonymous enumeration probing.
      const [ipLimit, emailLimit] = await Promise.all([
        tryRateLimit(forgotPasswordLimiter, `forgot:ip:${clientKey(req)}`),
        tryRateLimit(forgotPasswordLimiter, `forgot:email:${normalizedEmail}`),
      ]);
      if (!ipLimit.ok || !emailLimit.ok) {
        console.error("[rate-limit] forgot-password store unavailable; failing closed");
        return rateLimitUnavailable(res);
      }
      if (!ipLimit.result.allowed || !emailLimit.result.allowed) {
        const retryAfter = Math.max(
          ipLimit.result.retryAfterSeconds,
          emailLimit.result.retryAfterSeconds,
        );
        res.setHeader("Retry-After", String(retryAfter));
        // Same generic message: do not reveal whether the address exists.
        return res.status(429).json({ message: "Too many requests. Please try again later.", retryAfter });
      }

      // Configuration is checked before looking the account up, so the response
      // is identical for existing and non-existing accounts (no enumeration).
      const config = getEmailConfigStatus();
      if (!config.configured) {
        console.error(`[forgot-password] email not configured (${config.reason}); no reset email was sent.`);
        return res.status(503).json({
          message:
            "Password reset email is temporarily unavailable. Please try again later or contact support.",
        });
      }

      const [user] = await db.select().from(users).where(sql`lower(${users.email}) = ${normalizedEmail}`);

      // Always return the same shape, whether or not the account exists.
      if (!user) {
        return res.json({ message: GENERIC_RESET_RESPONSE });
      }

      // Generate a cryptographically secure, single-use token. Only the hash is stored.
      const resetToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = crypto.createHash("sha256").update(resetToken).digest("hex");
      const expiryMinutes = Number(process.env.RESET_TOKEN_EXPIRY_HOURS || 1) * 60;
      const expiresAt = new Date(Date.now() + expiryMinutes * 60 * 1000);

      // Invalidate any outstanding unused tokens for this user (single active link).
      await db
        .update(passwordResetTokens)
        .set({ used: true })
        .where(and(eq(passwordResetTokens.userId, user.id), eq(passwordResetTokens.used, false)));

      await db.insert(passwordResetTokens).values({
        userId: user.id,
        tokenHash,
        expiresAt,
        used: false,
      });

      // Build the reset link from trusted configuration, never a Host header.
      const template = buildPasswordResetEmail(resetToken, expiryMinutes);
      try {
        const result = await sendEmail({
          to: normalizedEmail,
          subject: template.subject,
          text: template.text,
          html: template.html,
        });
        if (!result.delivered) {
          throw new Error(result.error || "Email provider did not deliver");
        }
      } catch (deliveryError) {
        // Never log the token or link body.
        console.error(`[forgot-password] delivery failed for ${maskEmail(normalizedEmail)}:`, (deliveryError as Error).message);
        return res.status(502).json({
          message:
            "We could not send the reset email right now. Please try again later or contact support.",
        });
      }

      return res.json({ message: GENERIC_RESET_RESPONSE });
    } catch (error) {
      console.error("Forgot password error:", error);
      return res.status(500).json({ message: "Failed to process request" });
    }
  });

  // Verify reset token
  app.post("/api/auth/verify-reset-token", async (req: Request, res: Response) => {
    try {
      const limit = await tryRateLimit(verifyTokenLimiter, `verify:ip:${clientKey(req)}`);
      if (!limit.ok) {
        console.error("[rate-limit] verify-token store unavailable; failing closed");
        return rateLimitUnavailable(res);
      }
      if (!limit.result.allowed) {
        res.setHeader("Retry-After", String(limit.result.retryAfterSeconds));
        return res.status(429).json({ message: "Too many attempts. Please try again later." });
      }

      const { token } = req.body;
      if (!token) return res.status(400).json({ message: "Token is required" });

      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      const [resetToken] = await db
        .select()
        .from(passwordResetTokens)
        .where(
          and(
            eq(passwordResetTokens.tokenHash, tokenHash),
            eq(passwordResetTokens.used, false),
            gt(passwordResetTokens.expiresAt, new Date())
          )
        );

      if (!resetToken) {
        return res.status(400).json({ message: "Invalid or expired token" });
      }

      return res.json({ valid: true });
    } catch (error) {
      console.error("Verify token error:", error);
      return res.status(500).json({ message: "Failed to verify token" });
    }
  });

  // Reset password
  app.post("/api/auth/reset-password", async (req: Request, res: Response) => {
    try {
      const limit = await tryRateLimit(resetPasswordLimiter, `reset:ip:${clientKey(req)}`);
      if (!limit.ok) {
        console.error("[rate-limit] reset-password store unavailable; failing closed");
        return rateLimitUnavailable(res);
      }
      if (!limit.result.allowed) {
        res.setHeader("Retry-After", String(limit.result.retryAfterSeconds));
        return res.status(429).json({ message: "Too many attempts. Please try again later." });
      }

      const { token, newPassword } = req.body;
      if (!token || !newPassword) {
        return res.status(400).json({ message: "Token and new password are required" });
      }

      if (newPassword.length < 8) {
        return res.status(400).json({ message: "Password must be at least 8 characters" });
      }

      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      const [resetToken] = await db
        .select()
        .from(passwordResetTokens)
        .where(
          and(
            eq(passwordResetTokens.tokenHash, tokenHash),
            eq(passwordResetTokens.used, false),
            gt(passwordResetTokens.expiresAt, new Date())
          )
        );

      if (!resetToken) {
        return res.status(400).json({ message: "Invalid or expired token" });
      }

      // Update user password
      const passwordHash = await bcrypt.hash(newPassword, 12);
      await db
        .update(users)
        .set({ passwordHash, updatedAt: new Date() })
        .where(eq(users.id, resetToken.userId));

      // Mark token as used
      await db
        .update(passwordResetTokens)
        .set({ used: true })
        .where(eq(passwordResetTokens.id, resetToken.id));

      return res.json({ message: "Password has been reset successfully" });
    } catch (error) {
      console.error("Reset password error:", error);
      return res.status(500).json({ message: "Failed to reset password" });
    }
  });
}

function setAuthCookies(res: Response, accessToken: string, refreshToken: string) {
  const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
  };

  res.cookie(ACCESS_TOKEN_COOKIE, accessToken, { ...cookieOptions, maxAge: 15 * 60 * 1000 });
  res.cookie(REFRESH_TOKEN_COOKIE, refreshToken, { ...cookieOptions, maxAge: 7 * 24 * 60 * 60 * 1000 });
}
