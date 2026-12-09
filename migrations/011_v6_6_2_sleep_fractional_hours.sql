-- v6.6.2 — Sleep duration precision.
--
-- `sleep_entries.night_sleep`, `nap` and `total_sleep` were created as integer
-- hours in 0000_nostalgic_tempest.sql, but the Sleep Tracker accepts decimal
-- hours (e.g. 7.5 + 0.5) and the Dashboard renders one decimal place. PostgreSQL
-- silently rounded 7.5 to 8 on insert, so the stored value never matched what
-- the user entered. Widen the three columns to real (single-precision float).
--
-- This is a widening conversion and is safe to re-run. Existing integer values
-- are preserved exactly. No rows are deleted or rewritten beyond the cast.

ALTER TABLE "sleep_entries"
  ALTER COLUMN "night_sleep" TYPE real USING "night_sleep"::real,
  ALTER COLUMN "nap" TYPE real USING "nap"::real,
  ALTER COLUMN "total_sleep" TYPE real USING "total_sleep"::real;
