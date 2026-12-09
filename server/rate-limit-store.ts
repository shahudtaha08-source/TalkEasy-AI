/**
 * PostgreSQL-backed rate-limit store (Drizzle ORM).
 *
 * Attempt counting is one atomic upsert:
 *
 *   INSERT ... VALUES (key, window_start, 1, expires_at)
 *   ON CONFLICT (bucket_key, window_start) DO UPDATE SET hits = hits + 1
 *   RETURNING hits
 *
 * PostgreSQL serialises the conflicting update, so two app instances or N
 * concurrent requests observe a strictly increasing counter. No read-then-write
 * race exists and no per-process state is involved.
 *
 * The application database module is imported lazily so unit tests can import
 * the limiter module without DATABASE_URL and without opening a connection.
 */
import { eq, lte, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "@shared/schema";
import { rateLimitBuckets } from "@shared/schema";
import type { RateLimitResult, RateLimitStore } from "./rate-limit-types";
import { RateLimitStoreError, rateLimitErrorCode } from "./rate-limit-types";

export type AppDatabase = NodePgDatabase<typeof schema>;

let appDbPromise: Promise<AppDatabase> | null = null;

async function resolveDb(explicit?: AppDatabase): Promise<AppDatabase> {
  if (explicit) return explicit;
  if (!appDbPromise) {
    appDbPromise = import("./db").then((module) => module.db as AppDatabase);
  }
  return appDbPromise;
}

export class DrizzleRateLimitStore implements RateLimitStore {
  constructor(private readonly dbOverride?: AppDatabase) {}

  async hit(key: string, limit: number, windowMs: number, now: number): Promise<RateLimitResult> {
    const safeWindowMs = Math.max(1_000, Math.floor(windowMs));
    const nowMs = Number.isFinite(now) ? now : Date.now();
    const windowStart = new Date(Math.floor(nowMs / safeWindowMs) * safeWindowMs);
    const expiresAt = new Date(windowStart.getTime() + safeWindowMs);

    try {
      const database = await resolveDb(this.dbOverride);
      const [row] = await database
        .insert(rateLimitBuckets)
        .values({ bucketKey: key, windowStart, hits: 1, expiresAt })
        .onConflictDoUpdate({
          target: [rateLimitBuckets.bucketKey, rateLimitBuckets.windowStart],
          set: { hits: sql`${rateLimitBuckets.hits} + 1` },
        })
        .returning({ hits: rateLimitBuckets.hits });

      const hits = Number(row?.hits ?? 1);
      const allowed = hits <= limit;
      return {
        allowed,
        remaining: Math.max(0, limit - hits),
        retryAfterSeconds: allowed
          ? 0
          : Math.max(1, Math.ceil((expiresAt.getTime() - nowMs) / 1000)),
      };
    } catch (error) {
      throw new RateLimitStoreError(rateLimitErrorCode(error), error);
    }
  }

  async reset(key?: string): Promise<void> {
    try {
      const database = await resolveDb(this.dbOverride);
      if (key) {
        await database.delete(rateLimitBuckets).where(eq(rateLimitBuckets.bucketKey, key));
      } else {
        await database.delete(rateLimitBuckets);
      }
    } catch (error) {
      throw new RateLimitStoreError(rateLimitErrorCode(error), error);
    }
  }

  async prune(now: number = Date.now()): Promise<void> {
    try {
      const database = await resolveDb(this.dbOverride);
      await database.delete(rateLimitBuckets).where(lte(rateLimitBuckets.expiresAt, new Date(now)));
    } catch (error) {
      throw new RateLimitStoreError(rateLimitErrorCode(error), error);
    }
  }
}
