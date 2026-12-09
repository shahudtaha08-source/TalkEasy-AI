/**
 * Shared types for the rate-limit stores.
 *
 * Kept in a dependency-free module so both the in-memory limiter and the
 * PostgreSQL/Drizzle store can share them without an import cycle.
 */

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/** Backing store contract. Implementations must count atomically. */
export interface RateLimitStore {
  hit(key: string, limit: number, windowMs: number, now: number): Promise<RateLimitResult>;
  reset(key?: string): Promise<void>;
  prune(now?: number): Promise<void>;
}

export type RateLimitCheck =
  | { ok: true; result: RateLimitResult }
  | { ok: false; code: string };

/**
 * Wraps a database failure. The message deliberately contains only a coarse
 * error code — never the bucket key (which may be an IP), connection string or
 * query text — so it is safe to log.
 */
export class RateLimitStoreError extends Error {
  readonly code: string;

  constructor(code: string, cause?: unknown) {
    super(`Rate limit store unavailable (${code})`);
    this.name = "RateLimitStoreError";
    this.code = code;
    if (cause !== undefined) (this as { cause?: unknown }).cause = cause;
  }
}

/** Extracts a non-sensitive error code for logs and API responses. */
export function rateLimitErrorCode(error: unknown): string {
  if (error instanceof RateLimitStoreError) return error.code;
  const code = (error as { code?: unknown })?.code;
  if (typeof code === "string" && /^[A-Za-z0-9_]{1,40}$/.test(code)) return code;
  return "unknown";
}
