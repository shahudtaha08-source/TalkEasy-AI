-- TalkEasy v6.6.1 — health record provenance default
--
-- New health_daily_records rows must not be marked as simulated by default.
-- A row is demo-labelled only when the API explicitly receives isDemo=true
-- together with simulated wearable metrics (heart rate, SpO2, BP, ECG, steps).
--
-- Additive and idempotent: changes a column default only. Existing rows are
-- intentionally left untouched; their provenance must be reviewed by the owner
-- because the old default cannot distinguish real sleep/water entries from
-- seeded simulated snapshots.

ALTER TABLE health_daily_records
  ALTER COLUMN is_demo SET DEFAULT FALSE;

COMMENT ON COLUMN health_daily_records.is_demo IS
  'True only when the record contains explicitly simulated wearable metrics; real user-entered metrics must be false';
