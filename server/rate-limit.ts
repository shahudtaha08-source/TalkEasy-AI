/**
 * TalkEasy v6.6.3 — rate limiting.
 *
 * Two implementations share one contract:
 *
 *   • `RateLimiter` — deterministic, dependency-free, in-memory. Used by unit
 *     tests and by an explicitly-selected local-development backend. Its state
 *     is per-process and is NOT safe for multi-instance deployments.
 *   • `SharedRateLimiter` + `DrizzleRateLimitStore` — PostgreSQL-backed. Every
 *     attempt is one atomic upsert, so independent app instances and concurrent
 *     requests share a single counter.
 *
 * The exported singletons select the backend at import time:
 *
 *   RATE_LIMIT_BACKEND=postgres  (default) → shared PostgreSQL counters
 *   RATE_LIMIT_BACKEND=memory              → local only; rejected in production
 *
 * Database errors are never hidden with a fallback. `tryRateLimit` returns a
 * failure that callers must handle; auth callers fail closed (503).
 */
import { DrizzleRateLimitStore } from "./rate-limit-store";
import type {
  RateLimitCheck,
  RateLimitResult,
  RateLimitStore,
} from "./rate-limit-types";
import { rateLimitErrorCode } from "./rate-limit-types";

export type { RateLimitCheck, RateLimitResult, RateLimitStore } from "./rate-limit-types";

/** Deterministic in-memory limiter. Not multi-instance safe. */
export class RateLimiter {
  private hits = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  /** Records an attempt and returns whether it is allowed. */
  check(key: string, now: number = Date.now()): RateLimitResult {
    const since = now - this.windowMs;
    const existing = (this.hits.get(key) || []).filter((t) => t > since);

    if (existing.length >= this.limit) {
      const oldest = existing[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      this.hits.set(key, existing);
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }

    existing.push(now);
    this.hits.set(key, existing);
    return { allowed: true, remaining: Math.max(0, this.limit - existing.length), retryAfterSeconds: 0 };
  }

  reset(key?: string): void {
    if (key) this.hits.delete(key);
    else this.hits.clear();
  }

  /** Periodic cleanup so the map does not grow unbounded. */
  prune(now: number = Date.now()): void {
    const since = now - this.windowMs;
    this.hits.forEach((timestamps: number[], key: string) => {
      const kept = timestamps.filter((t) => t > since);
      if (kept.length === 0) this.hits.delete(key);
      else this.hits.set(key, kept);
    });
  }
}

/** Async facade over a shared store; the store owns the atomic counting. */
export class SharedRateLimiter {
  constructor(
    private readonly store: RateLimitStore,
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  check(key: string, now: number = Date.now()): Promise<RateLimitResult> {
    return this.store.hit(key, this.limit, this.windowMs, now);
  }

  reset(key?: string): Promise<void> {
    return this.store.reset(key);
  }

  prune(now: number = Date.now()): Promise<void> {
    return this.store.prune(now);
  }
}

export type AnyRateLimiter = RateLimiter | SharedRateLimiter;

export type RateLimitBackend = "postgres" | "memory";

export function selectedRateLimitBackend(): RateLimitBackend {
  const raw = (process.env.RATE_LIMIT_BACKEND || "").trim().toLowerCase();
  if (raw === "memory") {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "RATE_LIMIT_BACKEND=memory is not allowed in production: use the shared PostgreSQL limiter",
      );
    }
    return "memory";
  }
  if (raw === "postgres") return "postgres";
  if (raw === "") {
    // Unit tests are deterministic and must never touch a database; every real
    // runtime (development, integration, production) defaults to PostgreSQL.
    return process.env.NODE_ENV === "test" ? "memory" : "postgres";
  }
  throw new Error(`Unsupported RATE_LIMIT_BACKEND: ${raw}`);
}

const BACKEND = selectedRateLimitBackend();

function createLimiter(limit: number, windowMs: number): AnyRateLimiter {
  return BACKEND === "postgres"
    ? new SharedRateLimiter(new DrizzleRateLimitStore(), limit, windowMs)
    : new RateLimiter(limit, windowMs);
}

// Policy values are deliberately unchanged from v6.1.3.
export const forgotPasswordLimiter = createLimiter(5, 60 * 60 * 1000); // 5 / hour / key
export const verifyTokenLimiter = createLimiter(20, 15 * 60 * 1000); // 20 / 15 min / key
export const resetPasswordLimiter = createLimiter(10, 15 * 60 * 1000); // 10 / 15 min / key
export const pushSubscriptionLimiter = createLimiter(30, 60 * 60 * 1000); // 30 / hour / user
export const loginLimiter = createLimiter(10, 15 * 60 * 1000); // 10 / 15 min / key
export const cspReportLimiter = createLimiter(60, 60 * 1000); // 60 / min / IP

const ALL_LIMITERS: AnyRateLimiter[] = [
  forgotPasswordLimiter,
  verifyTokenLimiter,
  resetPasswordLimiter,
  pushSubscriptionLimiter,
  loginLimiter,
  cspReportLimiter,
];

/**
 * Runs `check` and converts a store failure into an explicit failure value.
 * Callers decide the policy: auth endpoints fail closed (503), telemetry
 * endpoints may fail open with a warning.
 */
export async function tryRateLimit(
  limiter: AnyRateLimiter,
  key: string,
  now?: number,
): Promise<RateLimitCheck> {
  try {
    return { ok: true, result: await limiter.check(key, now) };
  } catch (error) {
    return { ok: false, code: rateLimitErrorCode(error) };
  }
}

/** Startup probe so a missing table is visible in the logs, not just on login. */
export async function verifyRateLimitStore(
  limiter: AnyRateLimiter = loginLimiter,
): Promise<{
  ok: boolean;
  backend: RateLimitBackend;
  code?: string;
}> {
  try {
    await limiter.prune();
    return { ok: true, backend: BACKEND };
  } catch (error) {
    return { ok: false, backend: BACKEND, code: rateLimitErrorCode(error) };
  }
}

const JANITOR_INTERVAL_MS = 10 * 60 * 1000;
const JANITOR_KICKOFF_MS = 15 * 1000;

let janitor: NodeJS.Timeout | null = null;
let kickoff: NodeJS.Timeout | null = null;

async function pruneAll(): Promise<void> {
  for (const limiter of ALL_LIMITERS) {
    try {
      await limiter.prune();
    } catch (error) {
      console.warn(`[rate-limit] prune failed (${rateLimitErrorCode(error)})`);
    }
  }
}

/**
 * Deletes expired rows so the shared table cannot grow without bound. Runs once
 * shortly after boot and then every 10 minutes; all timers are unref'd so tests
 * and short-lived processes exit normally.
 */
export function startRateLimitJanitor(): void {
  if (janitor || BACKEND !== "postgres") return;
  janitor = setInterval(() => {
    void pruneAll();
  }, JANITOR_INTERVAL_MS);
  janitor.unref?.();
  kickoff = setTimeout(() => {
    void pruneAll();
  }, JANITOR_KICKOFF_MS);
  kickoff.unref?.();
}

export function stopRateLimitJanitor(): void {
  if (janitor) clearInterval(janitor);
  if (kickoff) clearTimeout(kickoff);
  janitor = null;
  kickoff = null;
}
