# Health-Data Provenance Review (Priority 2)

_Review date: 2026-12-08_
_Scope: `health_daily_records` (legacy daily snapshot) and `wearable_measurements` provenance._
_No production or hosted database was queried or modified. All SQL checks below were run only against
the isolated local cluster (`127.0.0.1:55432`)._

## 1. How `is_demo = true` rows were created

Evidence from the repository (not from a live database):

| Evidence | What it shows |
| --- | --- |
| `migrations/002_v6_new_tables.sql` line 57 | `is_demo BOOLEAN NOT NULL DEFAULT TRUE` and the comment `-- Always true in v6.0`. |
| `migrations/002_v6_new_tables.sql` lines 50–56, 104–113 | The wearable columns (`heart_rate`, `spo2`, `systolic_bp`, `diastolic_bp`, `ecg_status`, `steps`) are documented as "demo data in v6.0 - no real wearable connected". |
| `migrations/010_v6_6_1_health_demo_default.sql` | Changes the **default** to `false` and updates comments. It deliberately does **not** rewrite existing rows. |
| Legacy `server/routes.ts` (HEAD `4031e25`) | `POST /api/health-daily-records` destructured `isDemo` directly from the request body and passed it to Drizzle. The current client has no POST call to this endpoint, so `isDemo` was normally `undefined`; Drizzle omits an `undefined` column and PostgreSQL then applied the schema default `TRUE`. |
| Current `server/routes.ts` + `server/health-demo.ts` | `classifyHealthRecord` now defaults to `isDemo: false` and rejects simulated wearable fields unless the caller explicitly sends `isDemo: true`. |

Consequences:

1. A row with `is_demo = true` may mean **either**
   - it was intentionally generated as simulated demo data (the v6.0 behaviour described in the
     migration), **or**
   - it contains real user-entered wellness fields (sleep/water/stress/mood) that were saved by a
     client that did not send `isDemo`, so the old default stamped it `true`.
2. A row with `is_demo = false` does **not** prove the wearable values are real. A legacy client could
   have sent `isDemo: false` with simulated values before the classifier existed.
3. Therefore, **provenance of existing rows cannot be established from the schema, the code, or the
   flag alone.** It needs a human review of the actual data and/or user confirmation.

## 2. What was changed (safe, non-destructive)

| Change | File |
| --- | --- |
| Explicit classifier: simulated wearable fields require `isDemo === true`; non-boolean flags rejected | `server/health-demo.ts` |
| Route uses the classifier instead of trusting the request body | `server/routes.ts` |
| Drizzle default changed to `false` for new rows | `shared/schema.ts` |
| New-row default changed to `false`; existing rows untouched | `migrations/010_v6_6_1_health_demo_default.sql` |
| Mixed demo/real wearable readings no longer blend: demo rows are excluded from real averages and disclosed; demo-only periods stay flagged | `shared/insights.ts` |
| Regression tests for the above and for the legacy trend pages' demo disclosure | `tests/health-demo.test.ts`, `tests/insights.test.ts` |

No row was bulk-converted from `true` to `false`, relabelled, or deleted. `is_demo` on existing rows is
unchanged.

## 3. Proposed remediation (requires explicit owner approval)

The following plan is **not implemented**. It is reversible and never guesses provenance.

### Step A — read-only inventory (on a snapshot, not production live)

```sql
-- Counts by flag and whether wearable columns are populated.
SELECT is_demo,
       COUNT(*) AS rows,
       COUNT(*) FILTER (WHERE heart_rate IS NOT NULL OR spo2 IS NOT NULL
                         OR systolic_bp IS NOT NULL OR diastolic_bp IS NOT NULL
                         OR ecg_status IS NOT NULL OR steps IS NOT NULL) AS rows_with_wearable_fields,
       MIN(created_at) AS first_created,
       MAX(created_at) AS last_created
FROM health_daily_records
GROUP BY is_demo;
```

Also check per user/date and compare the `created_at` window with the deployment date of the
provenance fix. This is evidence gathering only.

### Step B — classify, do not mutate

| Observation | Suggested interpretation | Action |
| --- | --- | --- |
| `is_demo = true` and wearable fields populated | Likely v6.0 simulated snapshot | Keep `is_demo = true`, show demo label, exclude from real averages. |
| `is_demo = true` and only sleep/water/stress/mood populated | Ambiguous legacy real data | Keep `is_demo = true`, label "unverified legacy entry", offer the user an explicit confirmation prompt. |
| `is_demo = false` and wearable fields populated | Unproven even after the fix | Label "source not verified" until a device/import source is recorded. |

### Step C — additive, reversible schema (only after approval)

```sql
-- Forward
ALTER TABLE health_daily_records
  ADD COLUMN IF NOT EXISTS provenance TEXT
  CHECK (provenance IN ('legacy_unknown', 'demo', 'user_confirmed', 'device_import'));

-- Rollback
ALTER TABLE health_daily_records DROP COLUMN IF EXISTS provenance;
```

Backfill rules, if approved:

- `demo` only where the row is demonstrably simulated (wearable fields + pre-fix window + no user
  attestation).
- `user_confirmed` only after a user explicitly confirms the entry belongs to them.
- `legacy_unknown` for everything else. Never auto-promote to real.

### Step D — UI and API rules (test-backed)

1. `is_demo = true` or `provenance = 'demo'` → always show the demo/sample banner and never count the
   row in "real" summaries.
2. `provenance = 'legacy_unknown'` → show "unverified legacy entry", keep it out of medical-looking
   averages, allow the user to confirm or delete their own row.
3. `provenance IN ('user_confirmed', 'device_import')` → still show the source, not a blanket
   "verified" claim.
4. No endpoint may return demo rows to a "verified health data" view without the flag.

### Step E — verification after approval

- Apply the additive migration twice on the isolated test DB (idempotency).
- Run the unit, integration and E2E suites.
- Re-run the inventory query and confirm row counts and `is_demo` values are unchanged.
- Roll back by dropping the new column; confirm the app still starts and reads legacy rows.

## 4. Remaining limits

- The production data has not been inspected; the counts and ambiguity rate are unknown.
- No user has been asked to confirm any row.
- The legacy `health_daily_records` table has no device/source column, so even a `false` flag cannot
  prove a reading came from hardware. Real device data belongs in `wearable_measurements`
  (`source`, `device_label`, `is_demo`), which is the model the Insights pages already use.
- The Trends 30/90 pages still read the legacy table and therefore label wearable values as demo
  data. They should eventually migrate to `wearable_measurements`.
