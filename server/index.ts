import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
import { serveStatic } from "./static";
import { startMoodReminderScheduler } from "./mood-reminder-scheduler";
import { formatApiLogLine } from "./api-log";
import { resolveCspConfig, shouldApplyCspHeader } from "./csp";
import { registerCspReportRoute } from "./csp-report";
import { startRateLimitJanitor, verifyRateLimitStore } from "./rate-limit";
import { createServer } from "http";

const app = express();
const httpServer = createServer(app);

// Baseline hardening. The Express fingerprint is removed and a small set of
// safe headers is applied to every response. A Content-Security-Policy is not
// set here because the production bundle plus third-party embeds would need a
// deliberately reviewed policy; the headers below are safe for the SPA.
app.disable("x-powered-by");
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(self)");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  next();
});

if (process.env.NODE_ENV === "production") {
  // Render and similar hosts terminate TLS at a single proxy in front of the
  // app. Trusting exactly one hop makes req.ip and secure-cookie checks correct
  // without allowing a client to spoof an arbitrary X-Forwarded-For chain.
  app.set("trust proxy", 1);
  app.use((_req, res, next) => {
    res.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
    next();
  });
}

// Staged CSP rollout: off by default. When explicitly set to `report-only`, the
// *non-enforcing* report-only header is added to HTML navigations only. There is
// no enforcing path, and production without CSP_MODE is unchanged.
function loadCspConfig(): ReturnType<typeof resolveCspConfig> {
  try {
    return resolveCspConfig();
  } catch (error) {
    // A typo must not silently enable or disable a security control.
    console.error((error as Error).message);
    throw error;
  }
}
const cspConfig = loadCspConfig();
if (cspConfig) {
  const { headerName, headerValue } = cspConfig;
  app.use((req, res, next) => {
    if (shouldApplyCspHeader(req.method, req.path, req.headers.accept)) {
      res.setHeader(headerName, headerValue);
    }
    next();
  });
}

// Registered before the global JSON parser: the CSP endpoint enforces its own
// 8 KiB body cap and accepts browser CSP report content types.
registerCspReportRoute(app);

declare module "http" {
  interface IncomingMessage { rawBody: unknown; }
}

app.use(express.json({ verify: (req, _res, buf) => { req.rawBody = buf; } }));
app.use(express.urlencoded({ extended: false }));

// Serve crawler files explicitly so they are never handled by the SPA fallback.
app.get("/robots.txt", (_req, res) => {
  res.set("Cache-Control", "no-store, max-age=0");
  res.type("text/plain");
  res.send("User-agent: *\nAllow: /\n\nSitemap: https://talkeasy-ai-1.onrender.com/sitemap.xml\n");
});

app.get("/sitemap.xml", (_req, res) => {
  res.set("Cache-Control", "no-store, max-age=0");
  res.type("application/xml");
  res.send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://talkeasy-ai-1.onrender.com/</loc>
  </url>
</urlset>`);
});

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true });
  console.log(`${formattedTime} [${source}] ${message}`);
}

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  res.on("finish", () => {
    if (path.startsWith("/api")) {
      // Metadata only: never capture request payloads or response bodies.
      log(formatApiLogLine(req.method, path, res.statusCode, Date.now() - start));
    }
  });
  next();
});

(async () => {
  await registerRoutes(httpServer, app);

  // Shared rate limiting: probe the store once so a missing table/migration is
  // visible at boot, and start the bounded-row janitor. Auth routes fail closed
  // per request if the store is unavailable.
  const rateLimitStatus = await verifyRateLimitStore();
  if (!rateLimitStatus.ok) {
    console.error(
      `[rate-limit] store check failed (${rateLimitStatus.code}, backend=${rateLimitStatus.backend}); auth requests will fail closed until it recovers`,
    );
  }
  startRateLimitJanitor();

  // Background mood-reminder delivery (Web Push / FCM). No-op unless a provider
  // is configured, so local/dev runs without credentials stay silent.
  startMoodReminderScheduler();

  app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";
    console.error("Internal Server Error:", err);
    if (res.headersSent) return next(err);
    return res.status(status).json({ message });
  });

  if (process.env.NODE_ENV === "production") serveStatic(app);
  else {
    const { setupVite } = await import("./vite");
    await setupVite(httpServer, app);
  }

  const port = parseInt(process.env.PORT || "5000", 10);
  const host = process.env.HOST || (process.platform === "win32" ? "127.0.0.1" : "0.0.0.0");
  httpServer.listen(port, host, () => log(`serving on http://${host}:${port}`));
})();
