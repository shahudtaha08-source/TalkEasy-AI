-- TalkEasy v6.6.3 migration — Shared PostgreSQL rate limiting
--
-- Additive and idempotent: creates one table and one index, drops nothing and
-- rewrites no existing data. Safe to re-run against an existing database.
--
-- One row per (bucket_key, fixed window). Attempts are incremented with a
-- single atomic upsert, so multiple app instances and concurrent requests share
-- the same counter. `expires_at` bounds growth; the janitor deletes expired
-- rows. The table stores only the caller-supplied bucket key. Keys are
-- pseudonymous but can include an IP address or a normalised email
-- (`login:ip:203.0.113.5`, `forgot:email:user@example.test`), so treat the table
-- as personal data: it never stores passwords, tokens or request bodies, and
-- every row expires with its window.

CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket_key   TEXT        NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  hits         INTEGER     NOT NULL DEFAULT 0,
  expires_at   TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (bucket_key, window_start)
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_buckets_expires
  ON rate_limit_buckets (expires_at);

COMMENT ON TABLE rate_limit_buckets IS
  'Shared fixed-window rate-limit counters for multi-instance deployments (v6.6.3)';
COMMENT ON COLUMN rate_limit_buckets.bucket_key IS
  'Pseudonymous limiter key, e.g. login:ip:203.0.113.5 or forgot:email:... — no passwords/tokens/bodies; rows expire';
