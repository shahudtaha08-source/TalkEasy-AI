# Phase 3 — Staging Release Validation

_Date: 2026-12-09 (Asia/Kolkata)_
_Branch: `main` · HEAD: `4031e258e077c465756f022883096b0571b774a1`_

> **Status: NOT DEPLOYED.** Nothing in this document was applied to a hosted
> staging or production environment. No production/hosted database or credentials
> were used. All verification ran against the isolated local PostgreSQL cluster
> (`127.0.0.1:55432`) and local browser/server processes. A hosted-staging
> deployment requires the explicit approval described in §4.

## 1. Scope

Phase 3 audits the Phase 2 security work (shared PostgreSQL rate limiter +
report-only CSP), prepares the hosted-staging rollout and rollback runbooks, and
adds staging-only automated guards. It does not enable CSP enforcement, does not
change production defaults, and does not modify user data.

## 2. Phase 2 audit result

The implementation is internally consistent and fail-closed. The audit found
three documentation/accuracy defects and three operational conditions. All three
defects were fixed; the conditions are documented here and in the checklists.

| # | Finding | Severity | Action |
| --- | --- | --- | --- |
| A1 | Migration 012's column comment claimed the bucket key is “never personal data”, but keys can be `login:ip:<addr>` and `forgot:email:<email>` (pseudonymous personal data). | Medium (privacy/documentation) | **Fixed** in `migrations/012_v6_6_3_rate_limit_buckets.sql`: the comment and table comment now say pseudonymous, may contain IP/email, no passwords/tokens/bodies, every row expires. |
| A2 | `server/csp-policy.ts` still said it was “intentionally NOT wired into `server/index.ts`”. | Low (stale comment) | **Fixed**: the module now describes the report-only wiring and the absence of an enforcing path. |
| A3 | `tests/csp-policy.test.ts` still had the title “CSP is still not enabled in the server”. | Low (misleading test name) | **Fixed**: renamed to “no enforcing CSP header is hard-coded in the server”; assertions unchanged. |
| A4 | `NODE_ENV=production` sets `trust proxy = 1`. If a production-mode process is exposed directly (no proxy), a client can spoof `X-Forwarded-For` and mint rate-limit buckets. | High if mis-deployed | Documented as a **mandatory infrastructure condition** (§6): exactly one trusted reverse-proxy hop, process never directly reachable. Existing development behaviour remains “trust no proxy”. |
| A5 | Fixed-window boundaries are computed from each instance's clock; large clock skew can split a window. | Low | Documented: all instances must use NTP/clock sync (§5.5). |
| A6 | `POST /api/csp-report` exists even when `CSP_MODE=off`. | Low | Accepted: it is same-origin, 8 KiB capped, rate-limited and logs metadata only; it does not change browsing behaviour. |
| A7 | A missing `rate_limit_buckets` table does not abort server startup; auth fails closed per request. | Intended | Added an integration test that proves the boot probe logs `42P01` and login returns 503. |
| A8 | `docs/SETUP.md` and `.env.example` did not list migrations 009–012 or the new `CSP_MODE` / `RATE_LIMIT_BACKEND` variables; 003/004 order was wrong for a fresh DB. | Medium (deployment drift) | **Fixed**: env table, migration order (`004` before `003`), 009–012 notes, and release path updated. |

No code path that weakens security was found. There is **no enforcing CSP mode**,
no insecure in-memory fallback in production, and no unconditional trust of
`X-Forwarded-For`.

## 3. CSP behaviour verification

| Case | Expected | Evidence |
| --- | --- | --- |
| `CSP_MODE` unset / `off` | Neither `Content-Security-Policy` nor `…-Report-Only` | unit + integration (`default server emits no CSP header at all`) |
| `CSP_MODE=report-only`, `NODE_ENV=development` | Report-only header on HTML only; development policy allows Vite HMR | integration + Playwright (all E2E run under report-only) |
| `CSP_MODE=report-only`, `NODE_ENV=production` | Report-only header on HTML only; strict `script-src 'self' 'sha256-…'`; no `unsafe-inline`/`unsafe-eval` | integration (`production-mode staging build`) |
| `CSP_MODE=enforce` or any typo | Startup throws; never silently enables/disables | unit |
| API / static assets / `/sw.js` / manifest | No CSP header | integration |
| Violation reporting | 8 KiB cap, per-IP 60/min, generic 400/413/429/503, metadata-only logs | integration + unit |
| Rollback | Set `CSP_MODE=off` (or unset) and restart; no data or dependency | runbook §7 |

The Playwright suite runs with `CSP_MODE=report-only` and `e2e/csp-hardening.spec.ts`
observes the header, theme bootstrap, Google Fonts, blob download, service-worker
registration/activation, manifest fetch and a real browser-submitted violation.

## 4. Hosted-staging CSP report-only checklist

**Approval gate — do not start until an owner explicitly approves a staging
deployment. This repository's verification did not deploy anything.**

### 4.1 Before deployment

- [ ] Record the exact build commit/artifact (this tree is uncommitted; a hosted
      deploy needs an approved commit or artifact digest).
- [ ] `npm.cmd test`, `npm.cmd run test:integration`, `npm.cmd run test:e2e`,
      `node node_modules/typescript/bin/tsc --noEmit`, `npm.cmd run build` are green.
- [ ] Staging database is **not** production and has a current backup/snapshot.
- [ ] Apply `migrations/012_v6_6_3_rate_limit_buckets.sql` (idempotent) and verify:
      `\d rate_limit_buckets` shows the primary key `(bucket_key, window_start)`
      and `idx_rate_limit_buckets_expires`.
- [ ] Confirm exactly one reverse proxy/load balancer terminates TLS in front of
      the app and the Node process is not directly reachable.
- [ ] Confirm NTP/clock sync on every app instance.
- [ ] Set `NODE_ENV=production` (so the built client is served and the strict
      policy is used), `CSP_MODE=report-only`, `RATE_LIMIT_BACKEND=postgres` (or
      leave it unset — same result).
- [ ] Confirm rollback is ready: ability to set `CSP_MODE=off` and restart.

### 4.2 Deploy

- [ ] Deploy the approved build, not a dirty-tree snapshot.
- [ ] Watch startup logs for `[rate-limit] store check failed` (must be absent)
      and for the CSP mode line/absence of startup throws.
- [ ] Do **not** set `CSP_MODE=enforce`; the process will refuse to start.

### 4.3 Verify the header (read-only)

```sh
# HTML navigation: report-only present, enforcing absent
curl -sSI -H 'Accept: text/html' https://staging.example/ \
  | grep -i '^content-security-policy'

# API and service worker: no CSP header
curl -sSI -H 'Accept: text/html' https://staging.example/api/auth/user \
  | grep -i '^content-security-policy' || echo 'api: no CSP (expected)'
curl -sSI https://staging.example/sw.js \
  | grep -i '^content-security-policy' || echo 'sw: no CSP (expected)'
```

Accept only `Content-Security-Policy-Report-Only: … report-uri /api/csp-report`.
Any `Content-Security-Policy:` (without `-Report-Only`) is a stop condition.

### 4.4 Exercise the app (manual, real browser)

- [ ] Login / logout / refresh; wrong password reaches the 10/15-min limit and
      shows `Retry-After`.
- [ ] Dashboard, every lazily loaded route, charts/Recharts.
- [ ] Theme toggle in light/dark/system, including a hard reload (pre-paint script).
- [ ] Google Fonts load (or fallback text renders normally).
- [ ] Report download (blob URL) opens the file.
- [ ] PWA install / manifest, service-worker update and an offline app-shell load.
- [ ] Web Push reminder if a provider is configured; otherwise record “not configured”.
- [ ] Language switch for each locale (English fallback is acceptable).
- [ ] Find Help page; phone links and provenance render.

### 4.5 Watch the report stream

- [ ] Logs contain only `[csp-report] disposition=… directive=…`.
- [ ] No URLs, query strings, cookies, tokens, script samples or request bodies.
- [ ] Violations are categorised; unexpected `script-src` violations are a stop
      condition.
- [ ] Report intake stays within the 60/min per-IP budget in normal use.

### 4.6 Exit criteria

- Zero enforcing CSP headers.
- Zero unexpected `script-src`/`worker-src`/`manifest-src` violations.
- Known `style-src`/font/image categories only, or explained.
- 24–48 h observation with normal error/latency budgets.
- Owner signs off that report-only is acceptable for staging.

## 5. Shared rate limiter review

### 5.1 Migration 012

- Additive only: `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`,
  comments. No `DROP`, `DELETE`, `UPDATE`, `INSERT`, `TRUNCATE`, or `ALTER TABLE`.
- Primary key `(bucket_key, window_start)` — one row per key per fixed window.
- `expires_at = window_start + window`; the janitor deletes expired rows.
- Idempotent: applied twice to `talkeasy_test`, `talkeasy_e2e` and
  `talkeasy_integration` without error.
- Contains pseudonymous identifiers (IP/normalised email). Treat as personal
  data, restrict DB access, and keep the expiry cleanup running.

### 5.2 Atomic counting

Each attempt is a single `INSERT … ON CONFLICT … DO UPDATE SET hits = hits + 1
RETURNING hits`. PostgreSQL serialises conflicting updates, so concurrent
requests and independent instances share one counter without a read-then-write
race. Proven by the two-instance and 20-way concurrency integration tests.

### 5.3 Backend selection

| Configuration | Backend | Notes |
| --- | --- | --- |
| unset / `postgres` | `DrizzleRateLimitStore` | Default for development, integration, staging, production. |
| `memory` | in-process map | Unit tests and explicit local dev only; **throws** if `NODE_ENV=production`. |
| anything else | startup error | Typos cannot silently select an unreviewed backend. |

Policy values are unchanged: login 10/15 min, forgot-password 5/h per IP and per
email, verify-token 20/15 min, reset-password 10/15 min, push-subscription 30/h
per user, CSP reports 60/min per IP. A successful login resets only that
client's login bucket.

### 5.4 Boot probe, janitor and failure handling

- **Boot probe:** calls `loginLimiter.prune()`. On failure it logs
  `[rate-limit] store check failed (<code>, backend=postgres); auth requests will
  fail closed until it recovers` and continues startup. Requests then fail closed.
- **Janitor:** first run 15 s after boot, then every 10 min; deletes expired rows
  for all limiters. Timers are `unref()`'d so tests/short-lived processes exit.
- **Fail closed:** login, forgot-password, verify-token, reset-password and push
  subscription throttling return **503** on store errors; CSP report intake also
  returns 503. There is no in-memory fallback outside `NODE_ENV=test`.
- **Success reset:** a successful login awaits `loginLimiter.reset`; a reset
  failure is logged (`[rate-limit] login counter reset failed`) but does not fail
  the successful login and does not extend the budget.
- **Client identity:** only Express `req.ip` / socket address is used.
  `X-Forwarded-For` is never parsed by the limiter. Development trusts no proxy;
  production trusts exactly one hop.

### 5.5 Operational conditions

1. **Exactly one reverse proxy** in front of every production-mode instance
   (otherwise XFF spoofing can bypass per-IP limits). Restrict direct network
   access to the Node port.
2. **Clock sync (NTP)** on all instances; windows are derived from wall-clock time.
3. **Database availability now gates login** (intended fail-closed). Monitor the
   database and the 503 rate; page on `store check failed`.
4. **Database permissions:** the app role needs `SELECT/INSERT/UPDATE/DELETE` on
   `rate_limit_buckets` (no DDL at runtime).
5. **Retention:** expired rows are removed by the janitor and are safe to delete
   manually; they contain no credentials or request bodies.

## 6. Production environment and infrastructure checklist

### 6.1 Required environment variables

| Variable | Required | Production value / note |
| --- | --- | --- |
| `NODE_ENV` | yes | `production` — enables static client serving, secure cookies, HSTS, strict CSP policy and `trust proxy=1`. |
| `DATABASE_URL` | yes | Hosted PostgreSQL with TLS as required by the provider; not the local test cluster. |
| `JWT_SECRET` | yes | Strong random secret; boot fails in production if missing. |
| `JWT_REFRESH_SECRET` | yes | Strong random secret, different from `JWT_SECRET`. |
| `APP_PUBLIC_URL` | yes | Public HTTPS origin used to build password-reset links. |
| `RATE_LIMIT_BACKEND` | recommended | `postgres` (or omit). Never `memory` in production. |
| `CSP_MODE` | recommended | `off` (default) for normal production; `report-only` only on a staging deployment under this runbook. |
| `PORT` / `HOST` | as needed | Bind to the proxy network interface; never publicly reachable directly. |
| `EMAIL_PROVIDER` + provider keys | for password reset | `resend` / `sendgrid` / `mailgun` / `smtp`; `console` is refused in production. |
| `EMAIL_FROM`, `EMAIL_FROM_NAME` | recommended | Verified sending domain. |
| `SUPPORT_EMAIL` | recommended | Public support address. |
| `RESET_TOKEN_EXPIRY_HOURS` | optional | Default `1`. |
| `PUSH_PROVIDER`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | if Web Push | Leave unset/none to disable push honestly. |
| `FCM_SERVER_KEY` | legacy only | Leave empty unless using legacy FCM. |
| `OLLAMA_BASE_URL`, `OLLAMA_MODEL`, `AI_TIMEOUT` | if support chat | Not required for security validation. |
| `SESSION_SECRET` | if Replit auth mounted | Not mounted by default; if enabled, set a strong value. |

### 6.2 Infrastructure checklist

- [ ] One TLS-terminating reverse proxy/LB; exactly one hop; Node port firewalled.
- [ ] PostgreSQL backups/PITR and least-privilege app role.
- [ ] Migration 012 applied; `rate_limit_buckets` + expiry index present.
- [ ] Clock sync (NTP) on all instances and the database.
- [ ] Log aggregation captures `[rate-limit]` and `[csp-report]` metadata lines,
      with no PII expected from those lines.
- [ ] Alert on `store check failed`, sustained 503s on auth, and CSP report spikes.
- [ ] Secrets stored in the platform secret manager, not in the image/repo.
- [ ] No `.env` or test database URL in the deployed artifact.
- [ ] Health check uses an unauthenticated non-rate-limited route (e.g. `GET /`).

## 7. Rollback procedure

### 7.1 CSP (no data involved)

1. Set `CSP_MODE=off` (or remove it) in the staging/production environment.
2. Restart/redeploy the app.
3. Confirm responses contain **no** `Content-Security-Policy*` header.
4. App functionality is unchanged because report-only never blocked anything.

### 7.2 Shared rate limiter

- **Keep the table.** Rolling the app back while leaving `rate_limit_buckets` in
  place is safe; it is additive and unused by older code.
- **Do not drop the table while the shared-limiter code is running** — auth will
  fail closed (503) until it is restored.
- Dropping the table is a controlled last step only after the app is running a
  build that does not use it:

```sql
DROP TABLE IF EXISTS rate_limit_buckets;
```

There is no account content in this table — only pseudonymous limiter keys (IP / normalised email)
and hit counters. Re-applying migration 012 restores it.

### 7.3 Rate-limit backend emergency

`RATE_LIMIT_BACKEND=memory` is allowed only outside production and explicitly
throws under `NODE_ENV=production`. There is intentionally no production
fail-open switch.

## 8. Staging-only automated checks added in Phase 3

`tests/staging-readiness.test.ts` (runs in `npm.cmd test`):

1. Staging CSP is opt-in, report-only, non-enforcing; production policy uses the
   verified hash and no `unsafe-inline`/`unsafe-eval` for scripts.
2. No server file hard-codes an enforcing `Content-Security-Policy` header.
3. The CSP report route is mounted before the global JSON parser.
4. Migration 012 remains additive/idempotent/time-bounded and no longer claims
   the key is never personal data.
5. The boot probe converts a missing table (`42P01`) into a safe failure code.
6. The deployment/staging docs and `.env.example` keep the required runbook and
   environment entries.

Additional integration coverage:

- A production-mode build with `CSP_MODE=report-only` emits only the strict
  report-only header, with no script `unsafe-inline`, and no header on API/worker.
- Static assets and manifest never receive the document CSP header.
- A reachable database with **no schema** (migration 012 missing) logs
  `store check failed (42P01)` and login fails closed with 503, without logging
  credentials.

## 9. Remaining manual blockers

These cannot be completed from this environment and are owned by humans:

| # | Blocker | Deliverable |
| --- | --- | --- |
| M1 | Hosted-staging deployment and real-domain CSP observation | §4 checklist; requires explicit owner approval and a staging host. **Not performed.** |
| M2 | Find Help phone/hours verification against live providers | `docs/findhelp-manual-verification.md` |
| M3 | Owner approval for legacy health-data provenance | `docs/health-data-provenance-approval.md` |
| M4 | Native-speaker translation of the 74 missing keys | `docs/localization-review-workflow.md` |
| M5 | Production database migration 012 + proxy/clock/NTP confirmation | §6 checklists; requires production access not available here. |

## 10. Verification evidence (Phase 3 run)

All commands below were executed after the last Phase 3 change, against the
isolated cluster only.

| Check | Command | Result | Exit |
| --- | --- | --- | --- |
| Unit tests | `npm.cmd test` | **448 passed, 0 failed, 0 skipped** (49 `*.test.ts` files) | 0 |
| API integration | `npm.cmd run test:integration` | **24 passed, 0 failed** (8 suites, 33.25 s) | 0 |
| Browser E2E | `npm.cmd run test:e2e` | **22 passed, 0 failed** (6 spec files, desktop + mobile, 56.8 s) | 0 |
| TypeScript | `node node_modules/typescript/bin/tsc --noEmit` | no diagnostics | 0 |
| Production build | `npm.cmd run build` | client built in 11.53 s; `dist/index.cjs` 1.2 mb in 192 ms | 0 |
| Migration 012 ×2 | `psql -f migrations/012_…sql` on `talkeasy_test`, `talkeasy_e2e`, `talkeasy_integration` | all 6 runs exit 0; table + expiry index present; test-only rows 0 / 1 / 2 | 0 |
| Git state | `git rev-parse HEAD` / `branch --show-current` | `4031e258…` / `main` (unchanged) | — |

Notable Phase-3 integration evidence:

- A reachable database **without schema/migration 012** produced
  `[rate-limit] store check failed (42P01, backend=postgres); auth requests will
  fail closed` and login returned **503**, with no email/password in the logs.
- A **production-mode** build with `CSP_MODE=report-only` sent only
  `Content-Security-Policy-Report-Only` on the HTML document (strict
  `script-src 'self' 'sha256-…'`, no `unsafe-inline`/`unsafe-eval`), and no CSP
  header on `/api/auth/user` or `/sw.js`.
- Under report-only, `/sw.js`, `/manifest.webmanifest` and `/favicon.svg` never
  received the document CSP header.

> **No hosted staging result is claimed.** The production-mode check ran locally
> against `dist/index.cjs`; it is not evidence of a hosted deployment.

## 11. GO / NO-GO recommendation

**NO-GO for an unqualified production release.** **Conditional GO for a staged
release** scoped to:

- CSP **report-only** on a hosted staging environment only, after explicit owner
  approval; **no CSP enforcement/protection claim** until §4.6 passes and an
  enforcing mode is separately implemented and reviewed.
- Shared PostgreSQL rate limiting after migration 012 is applied, with the
  single-proxy/NTP/database-monitoring conditions in §5.5 and §6 satisfied.
- Find Help treated as “verify by phone before relying on it” until M2 is signed off.
- English fallback accepted for the 74 untranslated keys until M4 is signed off.

Production remains unchanged by default (`CSP_MODE=off`, PostgreSQL limiter), so
the only new production dependency is the `rate_limit_buckets` table and the
database availability that auth now requires by design.
