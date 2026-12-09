# Health-Data Provenance — Owner Approval Workflow

_Date prepared: 2026-12-09 (Asia/Kolkata)_
_Status: **no existing record was modified.** This workflow governs a future,
owner-approved change. The technical analysis is in
`docs/health-data-provenance.md`._

Scope: legacy `health_daily_records` rows whose `is_demo` flag cannot prove
provenance, and the proposed additive `provenance` column. Real device data in
`wearable_measurements` is out of scope unless the owner expands it.

## 1. Why approval is required

`health_daily_records.is_demo` was `DEFAULT TRUE` in v6.0, and the legacy POST
route could write real wellness fields without sending an explicit flag. As a
result:

- `is_demo = true` may be an intentional demo **or** a legacy real entry stamped
  by the old default.
- `is_demo = false` does not prove the wearable values came from hardware.

No code-only rule can fix this without guessing. Guessing could present demo
values as real (or delete real user data), so a human owner must approve the
interpretation and any backfill.

## 2. Roles

| Role | Responsibility | Cannot be the same person as |
| --- | --- | --- |
| Data owner (product/clinical) | Approves interpretation rules and any backfill | — |
| Engineering owner | Runs inventory, prepares migration/rollback, proves idempotency | — |
| Privacy/security reviewer | Confirms minimal data use, access control, retention | — |
| Second reviewer | Independent check of counts and sample rows | Engineering owner |

## 3. Evidence pack (read-only, before any decision)

Run only against a **snapshot or read replica**, never a live production primary,
and never with write credentials. Record the snapshot ID/date.

```sql
-- 1. Shape of the ambiguity, no personal content.
SELECT is_demo,
       COUNT(*) AS rows,
       COUNT(*) FILTER (WHERE heart_rate IS NOT NULL OR spo2 IS NOT NULL
                         OR systolic_bp IS NOT NULL OR diastolic_bp IS NOT NULL
                         OR ecg_status IS NOT NULL OR steps IS NOT NULL) AS rows_with_wearable_fields,
       MIN(created_at) AS first_created,
       MAX(created_at) AS last_created
FROM health_daily_records
GROUP BY is_demo
ORDER BY is_demo;

-- 2. Distribution over time (to compare with the provenance-fix deploy date).
SELECT date_trunc('month', created_at) AS month,
       is_demo,
       COUNT(*) AS rows
FROM health_daily_records
GROUP BY 1, 2
ORDER BY 1, 2;

-- 3. Small, redacted sample for human review (IDs only, no note text).
SELECT id, user_id, record_date, is_demo, created_at,
       (heart_rate IS NOT NULL) AS has_heart_rate,
       (steps IS NOT NULL) AS has_steps
FROM health_daily_records
ORDER BY created_at
LIMIT 50;
```

Also collect:

- Deployment date of the `classifyHealthRecord` fix and of migration 010.
- Confirmation that migration 010 changed only the default/comment.
- Any user support requests about demo vs real data.
- Row counts before/after the inventory (must be identical).

Do **not** export notes, journal text, mood values, or free-text fields into the
approval pack.

## 4. Decision options (owner chooses one)

| Option | What happens | Reversible? | Notes |
| --- | --- | --- | --- |
| **A. Label only (default)** | Keep all rows and `is_demo` values; keep the existing demo/unverified labels in the UI. | Yes (no change) | Lowest risk; does not resolve ambiguity. |
| **B. Additive `provenance` column** | Add a nullable `provenance` column with constrained values; backfill only where evidence supports it; leave everything else `legacy_unknown`. | Yes (drop column/values) | Recommended if the product needs to distinguish sources. |
| **C. User confirmation** | Ask each user to confirm ambiguous entries; only then set `user_confirmed`. | Yes | Requires product/UI work and user communication. |
| **D. Delete demo rows** | Destructive; requires a separate, explicit approval and backup. | No (unless restored) | **Not recommended**; do not combine with A/B/C. |

### 4.1 Backfill rules if option B is approved

- `demo` only where the row is demonstrably simulated (wearable fields populated
  before the fix, no user attestation, matches the v6.0 demo window).
- `user_confirmed` only after the user explicitly confirms the entry.
- `device_import` only with a recorded device/import source.
- Everything else `legacy_unknown`. **Never auto-promote to real.**
- Never bulk-convert `is_demo = true` to `false`.
- `is_demo = true` or `provenance = 'demo'` must always show the demo banner and
  stay out of “real” averages.

The proposed forward/rollback SQL is in `docs/health-data-provenance.md` §3C:

```sql
ALTER TABLE health_daily_records
  ADD COLUMN IF NOT EXISTS provenance TEXT
  CHECK (provenance IN ('legacy_unknown', 'demo', 'user_confirmed', 'device_import'));

-- Rollback
ALTER TABLE health_daily_records DROP COLUMN IF EXISTS provenance;
```

## 5. Approval record (must be completed before code changes)

| Field | Value |
| --- | --- |
| Change/decision ID | |
| Snapshot/replica used | |
| Inventory date | |
| Total rows / `is_demo=true` / `is_demo=false` | |
| Rows with wearable fields | |
| Chosen option (A/B/C/D) | |
| Backfill rules approved (quote them) | |
| Explicitly out of scope | |
| Data owner name/date | |
| Privacy reviewer name/date | |
| Engineering owner name/date | |
| Rollback owner | |
| User communication needed? | |

Attach the redacted inventory output and the signed decision. Store it with the
release record, not in the repository if it contains operational detail.

## 6. Execution guardrails (if approved)

1. Take/verify a fresh backup or snapshot; record the restore point.
2. Test the additive migration **twice** on an isolated database.
3. Confirm row counts and `is_demo` values are unchanged after the migration.
4. Backfill only with the approved rules; log counts per category (no row content).
5. Run `npm.cmd test`, `npm.cmd run test:integration`, `npm.cmd run test:e2e`,
   TypeScript and the build.
6. Re-run the inventory and compare with the approval record.
7. Do not delete or relabel any row outside the approved option.

## 7. Rollback

1. Stop writes/backfill job.
2. `ALTER TABLE health_daily_records DROP COLUMN IF EXISTS provenance;`
3. Confirm the app starts and reads legacy rows normally.
4. Confirm row counts and `is_demo` values still match the pre-change baseline.
5. If option D was approved, restore from the recorded snapshot (separate step,
   not part of this workflow by default).

## 8. Current state

- No production or hosted database was inspected or modified in Phases 1–3.
- No existing row was converted, relabelled, or deleted.
- Migration 010 changed only the new-row default and the column comment.
- The `provenance` column is **not implemented** and must not be added without
  the approval record in §5.
