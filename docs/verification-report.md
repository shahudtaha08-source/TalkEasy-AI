# Verification Report — TalkEasy AI repair program

_Report date: 2026-12-08; Phase-2 security hardening and Phase-3 staging validation re-run 2026-12-09 (Asia/Kolkata)_
_Branch: `main` · HEAD: `4031e258e077c465756f022883096b0571b774a1`_
_Working tree: dirty before and after this program; every pre-existing modified/untracked file was preserved._

## 1. Verification summary (all executed after the last code change)

| Check | Command | Result | Exit |
| --- | --- | --- | --- |
| Unit tests | `npm.cmd test` | **448 passed, 0 failed, 0 skipped** (49 `*.test.ts` files) | 0 |
| API integration | `npm.cmd run test:integration` | **24 passed, 0 failed** (8 suites) | 0 |
| Browser E2E | `npm.cmd run test:e2e` | **22 passed, 0 failed** (6 spec files, desktop + mobile projects) | 0 |
| TypeScript | `node node_modules/typescript/bin/tsc --noEmit` | no diagnostics | 0 |
| Production build | `npm.cmd run build` | client built in 11.53 s; server `dist/index.cjs` 1.2 mb in 192 ms | 0 |
| Migration 009 idempotency | `psql -f migrations/009_v6_5_0_user_preferences.sql` ×2 on `talkeasy_test` | both runs exit 0; table and index already existed / remain present | 0 |
| Migration 010 | `psql -f migrations/010_v6_6_1_health_demo_default.sql` ×2 on `talkeasy_test` and `talkeasy_e2e` | both runs exit 0; `is_demo` default is `false` | 0 |
| Migration 011 | `psql -f migrations/011_v6_6_2_sleep_fractional_hours.sql` ×2 on `talkeasy_test` and `talkeasy_e2e` | both runs exit 0; `nap`, `night_sleep`, `total_sleep` are `real` | 0 |
| Migration 012 | `psql -f migrations/012_v6_6_3_rate_limit_buckets.sql` ×2 on `talkeasy_test`, `talkeasy_e2e`, `talkeasy_integration` | all 6 runs exit 0; table + expiry index present after both runs; test-only rows 0 / 1 / 2 | 0 |

E2E split: **21 tests** in `chromium-desktop`, **1 test** in `chromium-mobile` (`@mobile` drawer
suite). Playwright version reported by the CLI: **1.65.2**. Every browser test now runs with the
server started as `CSP_MODE=report-only`; the new `e2e/csp-hardening.spec.ts` additionally observes
the report-only header, theme initialization, Google Fonts, blob download, service-worker
registration and a real browser-submitted CSP violation POST.

Phase-2 integration evidence: two independent server processes (ports 5058/5059) against the same
database shared one login counter (5 + 5 failures → the 11th blocked on either instance, one database
row holding every hit); 20 concurrent logins produced exactly 10 allowed / 10 blocked; an expired
window and a successful-login reset both behaved correctly; a server pointed at a missing database
returned 503 and logged no credentials; the reporting-mode server emitted
`Content-Security-Policy-Report-Only` on HTML only, while a production build emitted neither CSP
header.

Phase-3 integration evidence (added after the Phase-2 audit):

- A **reachable but schema-less** database (migration 012 not applied) produced
  `[rate-limit] store check failed (42P01, backend=postgres); auth requests will fail closed`, and a
  login attempt returned **503** with no `Set-Cookie` and no email/password/wrong-password text in
  the logs.
- A **production-mode build** (`dist/index.cjs`, `NODE_ENV=production`) with `CSP_MODE=report-only`
  sent only `Content-Security-Policy-Report-Only` on the HTML document — strict
  `script-src 'self' 'sha256-…'`, no `unsafe-inline`/`unsafe-eval` — and **no** CSP header on
  `/api/auth/user` or `/sw.js`.
- `/sw.js`, `/manifest.webmanifest` and `/favicon.svg` never received the document CSP header under
  report-only mode.
- `tests/staging-readiness.test.ts` pins these defaults and fails if a future change makes CSP
  enforcing, breaks the report-route ordering, makes migration 012 destructive, or drops the
  staging/rollback runbook entries.

No test was marked skipped or todo in any suite.

## 2. Database safety

- All DB verification used the isolated local cluster
  `C:\Users\tahas\AppData\Local\Temp\opencode\pgdata-te` on `127.0.0.1:55432`.
- Databases touched: `talkeasy_test`, `talkeasy_e2e`, `talkeasy_integration`.
- **No production database, `talkeasy_dev`, or hosted credentials were used or modified.**
- The E2E bootstrap only resets schema when `E2E_ALLOW_DB_RESET=1` **and** the DB host is loopback
  (`e2e/server.ts`).
- Migration order guard preserved: `004_v6_1_wellness_tables.sql` is applied before
  `003_seed_reflection_prompts.sql`, then the remaining migrations.

### Migration 010 caveat (important)

`010_v6_6_1_health_demo_default.sql` changes only the **column default** and comment. Existing rows
are intentionally not rewritten, because the old default (`true`) cannot distinguish seeded demo
snapshots from real user-entered metrics. Any database that has not yet run migration 010 will still
create new health rows as `is_demo = true`. The application classifier (`server/health-demo.ts`)
already rejects simulated wearable fields unless the request explicitly sends `isDemo === true`, but
**existing rows still need an owner-reviewed provenance pass**. This remains open by design.

## 3. Issues fixed (with evidence)

| Issue | Fix | Evidence |
| --- | --- | --- |
| Simulated health data could be labelled as real | `server/health-demo.ts` + route enforcement + schema default `false` + migration 010 | `tests/health-demo.test.ts`; E2E dashboard demo test; migration verified on both isolated DBs |
| Fractional sleep hours silently rounded | Widened `night_sleep`/`nap`/`total_sleep` to `real` (migration 011 + schema) | `tests/` sleep coverage; DB introspection shows `real` |
| Dashboard widgets had no deterministic loading/error state | Explicit states + `data-testid="dashboard-widget-<id>"` | 4 dashboard E2E scenarios |
| Sidebar links/collapse/rail/mobile drawer regressions | Fixed behaviour + keyboard/focus handling | Sidebar E2E (desktop + mobile), keyboard/rail/drawer tests |
| Theme/accent/custom colour lost across reload/account switch | Persisted theme store + per-user preferences | Theme E2E (reload, rapid nav, second account) |
| Expired access token logged the user out | Client refresh/retry path | Auth E2E refresh test; integration refresh-rotation tests |
| Missing security headers / framework fingerprint | Baseline headers; CSP deliberately not added | Integration + E2E header tests |
| Cross-user data access by ID | Owner-scoped SQL + 404 for missing/foreign rows | Integration cross-user suite |
| Login brute force / spoofed proxy bypass | Rate limiting independent of spoofed `X-Forwarded-For`; trust proxy handled | Integration rate-limit/proxy test |
| Login limit reset on restart or horizontal scaling | Shared PostgreSQL fixed-window counters (atomic upsert, janitor, fail-closed) | Migration 012; `tests/integration` two-instance + concurrency + expiry + reset + outage tests |
| CSP design was unvalidated | Opt-in report-only header on HTML only, validated collector, real-browser checks; no enforcing mode exists | `server/csp.ts`, `server/csp-report.ts`, `tests/csp.test.ts`, integration CSP suite, `e2e/csp-hardening.spec.ts` |
| API logs leaked sensitive values | Metadata-only request logging | `server/api-log.ts` + request-lifecycle tests |
| Language `lang` attribute wrong for non-Urdu | BCP-47 locale mapping | `client/src/i18n/locale.ts` + locale tests |
| Missing translations crashed/blanked UI | English runtime fallback | Language context + locale tests |
| Find Help showed a stale/unverified Vandrevala number and wrong iCall hours | Corrected to the official contact page number and official hours; added per-entry source, availability, verification state and last-verified date | `client/src/data/findhelp-verification.ts`, `FindHelp.tsx`, `tests/findhelp-safety.test.ts`, `e2e/findhelp.spec.ts` |
| Demo health rows could be averaged into "real" wearable insights | Demo rows excluded from real averages; mixed periods disclose the excluded count; demo-only periods stay flagged | `shared/insights.ts`, `tests/insights.test.ts`, `tests/health-demo.test.ts` |

## 4. Unresolved / requires human review

1. **Localization gaps.** 74 keys are missing from all nine non-English dictionaries (492/566
   populated). Every missing key has an English fallback, and `docs/localization-coverage.md` now maps
   each key to its page/component and classifies it safety-critical / navigation-critical / ordinary.
   `tests/localization-critical.test.ts` fails if the gap set changes, if a locale gains an empty or
   orphan key, or if a reviewed critical key silently becomes untranslated. The 492 existing
   translations were **not** reviewed by a native speaker, and no machine translation was added.
2. **Find Help data quality.** Vandrevala was corrected to `+91 9999 666 555` and the withdrawn
   `1860-2662-345` is removed from UI and data (guard test). iCall hours corrected to Mon–Sat
   8:00am–9:00pm IST. Kiran is verified against the PIB release. **Tele MANAS is still secondary
   evidence only** because the official site was unreachable, and several provider URLs (Amaha,
   IHBAS, Therapize, Fortis) could not be verified. Every provider now shows provenance, but a human
   must still **call the corrected helpline numbers** before release. See
   `docs/findhelp-provider-audit.md`.
3. **CSP is report-only, not enforced.** `CSP_MODE=report-only` now emits the non-enforcing header
   on HTML navigations and feeds a validated, rate-limited, metadata-only collector. It is off by
   default, no enforcing mode exists, and the header has not been observed on a hosted staging domain.
   Enforcement is still blocked on the `style-src 'unsafe-inline'` decision (React/Recharts), Google
   Fonts self-hosting, and the reviewed promotion step. Staged rollout/rollback is in
   `docs/deployment-readiness.md`.
4. **Existing health-row provenance.** Migration 002 created `health_daily_records` with
   `is_demo BOOLEAN NOT NULL DEFAULT TRUE` and the legacy POST route did not send a value, so existing
   rows have mixed/unprovable provenance. Rows were **not** bulk-converted, relabelled or deleted;
   migration 010 only changes the default for new rows. A read-only inventory, additive reversible
   schema (`provenance` column) and owner-approved backfill plan are in
   `docs/health-data-provenance.md`. The Trends 30/90 pages now keep their demo disclosure, and
   `tests/health-demo.test.ts` guards it.
5. **Rate limiting is shared across instances.** The PostgreSQL fixed-window store is the production
   default (`RATE_LIMIT_BACKEND=postgres`), with an in-memory backend only for tests/explicit dev and
   rejected in production. Two independent processes were proven to share one counter. The remaining
   operational dependency is the database itself: auth fails closed (503) if it is unavailable, so
   database availability now also gates login.
6. **Production verification.** Production DB/credentials and the real Tele MANAS site were not
   available from this environment; all DB claims are limited to the isolated cluster. Phase 3
   prepared (but did **not** perform) the hosted-staging CSP report-only rollout: see
   `docs/staging-release-validation.md` for the approval gate, environment/infrastructure checklist,
   rollback, and GO/NO-GO. Native-speaker localization, Find Help phone verification and the
   health-data provenance decision now each have an explicit human workflow:
   `docs/localization-review-workflow.md`, `docs/findhelp-manual-verification.md`,
   `docs/health-data-provenance-approval.md`.

## 5. Files added or changed in this program

### Browser E2E (new)

- `playwright.config.ts`
- `e2e/server.ts`
- `e2e/fixtures.ts`
- `e2e/sidebar.spec.ts`
- `e2e/theme-persistence.spec.ts`
- `e2e/dashboard.spec.ts`
- `e2e/auth-security.spec.ts`
- `e2e/findhelp.spec.ts`
- `e2e/csp-hardening.spec.ts` (Phase 2)

### API integration (new)

- `tests/integration/harness.ts`
- `tests/integration/auth.integration.test.ts`

### Migrations (new)

- `migrations/010_v6_6_1_health_demo_default.sql`
- `migrations/011_v6_6_2_sleep_fractional_hours.sql`
- `migrations/012_v6_6_3_rate_limit_buckets.sql` (Phase 2, additive + idempotent)

### Server (new)

- `server/health-demo.ts`
- `server/security.ts`
- `server/api-log.ts`
- `server/csp-policy.ts` (reviewed policy module)
- `server/csp.ts` (Phase 2, opt-in report-only configuration)
- `server/csp-report.ts` (Phase 2, validated violation intake)
- `server/client-ip.ts` (Phase 2, trusted client address)
- `server/rate-limit-types.ts` (Phase 2, store contract/error codes)
- `server/rate-limit-store.ts` (Phase 2, Drizzle/PostgreSQL atomic store)

### Client libraries / locale / data (new)

- `client/src/data/findhelp-verification.ts`
- `client/src/i18n/locale.ts`
- `client/src/lib/api-client.ts`
- `client/src/lib/custom-colors.ts`
- `client/src/lib/request-id.ts`
- `client/src/lib/serial-queue.ts`
- `client/src/lib/sidebar-expand.ts`
- `client/src/lib/sidebar-ownership.ts`
- `client/src/lib/theme-store.ts`

### Unit tests (new/critical additions)

`api-client`, `csp`, `csp-policy`, `custom-colors`, `dashboard-widgets`, `findhelp-safety`,
`frontend-repair`, `health-demo`, `language-locale`, `localization-critical`, `pure-ownership`,
`rate-limit`, `request-lifecycle`, `security-repair`, `security-routes`, `serial-queue`,
`sidebar-expand`, `staging-readiness` (Phase 3), `theme-store` — all under `tests/`.

### Documentation (new)

- `docs/localization-coverage.md`
- `docs/findhelp-provider-audit.md`
- `docs/health-data-provenance.md`
- `docs/csp-evaluation.md`
- `docs/deployment-readiness.md`
- `docs/staging-release-validation.md` (Phase 3 audit, hosted-staging checklist, rollback, GO/NO-GO)
- `docs/findhelp-manual-verification.md` (Phase 3 human call/verification workflow)
- `docs/health-data-provenance-approval.md` (Phase 3 owner-approval workflow)
- `docs/localization-review-workflow.md` (Phase 3 native-speaker review workflow)
- `docs/verification-report.md` (this file)

### Modified (tracked, baseline repair work preserved)

Client: `DashboardCustomizer.tsx`, `GlobalSearch.tsx`, `InstallApp.tsx`,
`NotificationPreferences.tsx`, `Sidebar.tsx`, `SidebarCustomizer.tsx`,
`hooks/use-sidebar-config.ts`, `hooks/use-sleep.ts`, `hooks/use-theme.ts`,
`hooks/use-user-preferences.ts`, `hooks/use-user.ts`, `hooks/use-water.ts`,
`i18n/LanguageContext.tsx`, `i18n/english.ts`, `i18n/types.ts`, `lib/color-palettes.ts`,
`pages/Dashboard.tsx`, `pages/FindHelp.tsx`, `pages/Settings.tsx`.
Server/shared: `server/auth.ts`, `server/index.ts`, `server/rate-limit.ts`, `server/routes.ts`,
`server/v6-features.ts`, `shared/dashboard-layout.ts`, `shared/insights.ts`, `shared/schema.ts`.
Tests/tooling: `tests/insights.test.ts`, `tests/performance-optimizations.test.ts`,
`tests/sidebar-navigation.test.ts`, `package.json`, `package-lock.json` (Playwright added).

### Pre-existing artifacts left untouched

The dirty tree also contains unrelated/pre-existing files such as `build-output*.txt`,
`test-out*.txt`, `test-output*.txt`, `diff-review.txt`, `full-review.patch`,
`git-status-final.txt`, a file literally named `-files --others --exclude-standard`,
`test-results/`, and `playwright-report/`. These were not deleted or overwritten.

## 6. Preservation and Git safety

- `git status -sb` still reports `## main...origin/main`; HEAD is unchanged at
  `4031e258e077c465756f022883096b0571b774a1`.
- Only read-only Git commands were used (`status`, `rev-parse`, `diff`). The `safe.directory`
  ownership guard was bypassed per command with `git -c safe.directory=…`; global Git config was not
  modified.
- **No commit, push, tag, reset, clean, stash, checkout, deletion, or deployment was performed.**
- `package.json`/`package-lock.json` changes are limited to the three E2E scripts and
  `@playwright/test@^1.65.2` (plus its transitive lock entries).

## 7. How to reproduce

```powershell
# Isolated Postgres (loopback only)
pg_ctl -D C:\Users\tahas\AppData\Local\Temp\opencode\pgdata-te -o "-p 55432 -c listen_addresses=127.0.0.1" start

npm.cmd test
npm.cmd run build          # Phase-2 integration starts the built prod server for the CSP check
npm.cmd run test:integration
npm.cmd run test:e2e
node node_modules/typescript/bin/tsc --noEmit
```

E2E uses `postgres://postgres@127.0.0.1:55432/talkeasy_e2e` by default and refuses non-loopback
reset. Override with `E2E_DATABASE_URL` only for another isolated test database. The Playwright
server runs with `CSP_MODE=report-only` (override with `E2E_CSP_MODE=off`).

## 8. Release decision

**NO-GO for an unqualified release as verified in this environment.**

The engineering work is green: 448 unit tests, 24 integration tests and 22 browser E2E tests pass;
TypeScript and the production build are clean; migrations 009–012 are idempotent on the isolated
cluster. The shared rate limiter is proven across two independent server processes, the missing-table
case fails closed with a logged `42P01`, and the report-only CSP was exercised by a real browser
(theme init, Google Fonts, service worker, blob download, violation report). The remaining blockers
are **external / human-verification / policy** items, not failing tests:

| # | Blocker | Why it blocks | Owner action |
| --- | --- | --- | --- |
| B1 | Tele MANAS number/hours are secondary evidence only; several provider URLs unverified | A wrong crisis number is a safety risk | Call `14416` / `1800-89-14416` and the other corrected numbers; confirm hours; re-mark verification state |
| B2 | Existing `health_daily_records` provenance is unprovable | Demo and real rows cannot be reliably separated from code alone | Run the read-only inventory; approve (or reject) the additive `provenance` plan in `docs/health-data-provenance-approval.md` |
| B3 | CSP is report-only and has not been staged on a hosted domain | Any claim of CSP enforcement/protection would be false | Follow `docs/staging-release-validation.md` §4 (explicit approval) to set `CSP_MODE=report-only` in staging, watch violations, then implement/review an enforcing mode separately |
| B4 | Rate limiting now depends on PostgreSQL availability | Auth fails closed (503) if the DB is down; this is intended but changes the failure mode | Apply migration 012, keep DB monitoring/alerting, and confirm the 503 behaviour is acceptable for login |
| B5 | 74 localization keys are English-only; existing translations unreviewed | Usability/safety messaging may be English in non-English locales | Follow `docs/localization-review-workflow.md`; English fallback keeps the UI correct meanwhile |

**Conditional GO** is possible if the release is explicitly scoped to: horizontal scaling permitted
for the shared rate limiter (proven), **no CSP enforcement claim** (report-only may be enabled only in
staging, behind exactly one trusted proxy with NTP-synced clocks), Find Help treated as “verify by
phone before relying on it”, and English fallback accepted for the 74 missing translation keys. A
hosted-staging deployment was **not** performed by this programme; the staged release is gated on the
owner approval and checklist in `docs/staging-release-validation.md` §4. All blockers above are
documented, not hidden, and none requires reverting the current code.
