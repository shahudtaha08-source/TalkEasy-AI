# Deployment Readiness: CSP and Rate Limiting

_Date: 2026-12-09_
_Status: **implemented and locally verified**. The shared PostgreSQL rate limiter is the production
default. CSP remains **report-only and opt-in** (`CSP_MODE=report-only`); no enforcing
`Content-Security-Policy` exists in the codebase. Nothing here was applied to a production or hosted
environment._

> **Phase 3 companions.** The hosted-staging approval gate, production environment/infrastructure
> checklist, rollback runbook and GO/NO-GO live in `docs/staging-release-validation.md`. The
> human-owned blockers have dedicated workflows: `docs/findhelp-manual-verification.md`
> (helpline calls), `docs/health-data-provenance-approval.md` (legacy health rows) and
> `docs/localization-review-workflow.md` (native-speaker review of the 74 missing keys).

## 1. Content-Security-Policy

### 1.1 What is wired

| Module | Responsibility |
| --- | --- |
| `server/csp-policy.ts` | Reviewed directive set and the inline-theme SHA-256. Unchanged policy text. |
| `server/csp.ts` | Parses `CSP_MODE` (`off` default, `report-only` opt-in), builds the header with `report-uri /api/csp-report`, and decides which responses get it. |
| `server/csp-report.ts` | `POST /api/csp-report`: 8 KiB body cap, per-IP rate limit, strict payload validation, metadata-only logging. |
| `server/index.ts` | Applies the header to HTML navigations only and mounts the report route before the global JSON parser. |

Design guarantees:

- **Never enforcing.** Only `Content-Security-Policy-Report-Only` can be emitted. `CSP_MODE=enforce`
  is rejected at startup rather than silently ignored.
- **Off by default.** With no `CSP_MODE`, an untouched production deployment sends neither
  `Content-Security-Policy` nor `Content-Security-Policy-Report-Only`.
- **HTML only.** `shouldApplyCspHeader` requires `GET`/`HEAD`, a `text/html` Accept header, and a
  non-`/api/` path. API, asset and service-worker responses are untouched.
- **No weakening.** Production `script-src` is `'self'` plus the verified theme hash — no
  `'unsafe-inline'`/`'unsafe-eval'`. The development policy is broader only because Vite injects a
  refresh preamble and HMR WebSocket, and it is never used for a production build.
- **Rollback.** Unset `CSP_MODE` (or set `CSP_MODE=off`) and restart. There is no data migration or
  app dependency, so functionality is unchanged.

### 1.2 Validation against the real app

| App requirement | Evidence | Covered by |
| --- | --- | --- |
| Pre-paint theme script | inline `<script>` in `client/index.html` and `dist/public/index.html` | `script-src 'self' 'sha256-Bjcdpkl0yUUkcvw+FOIVUWftrXA2UGfOXHGfYo0kXaM='`; SHA check in `tests/csp-policy.test.ts` |
| App bundles / lazy chunks | hashed `/assets/*.js` | `script-src 'self'` |
| Google Fonts stylesheet | `https://fonts.googleapis.com/css2?...` | `style-src ... https://fonts.googleapis.com`; real-browser link assertion |
| Google Fonts files | `https://fonts.gstatic.com` | `font-src` and `connect-src` |
| React/Recharts inline styles | inline `style` attributes | `style-src 'unsafe-inline'` (CSP nonces do not cover style attributes) |
| Icons / generated images | same-origin, `data:`, `blob:` | `img-src 'self' data: blob:` |
| Report download | `new Blob(...)` + `URL.createObjectURL` in `client/src/pages/ReportLibrary.tsx` | real-browser blob download test |
| API calls | same origin `/api/*` | `connect-src 'self'` |
| PWA service worker | `/sw.js` | `worker-src 'self'`; real-browser register/activate test |
| PWA manifest | `/manifest.webmanifest` | `manifest-src 'self'`; real-browser fetch test |
| Vite HMR (dev only) | inline refresh preamble + `ws://localhost:<port>` | separate development policy |
| No inline handlers / `eval` | grep for `javascript:`, `eval(`, `new Function`, `dangerouslySetInnerHTML` | none found in `client/src` |

Production policy (report-only during rollout):

```
default-src 'self';
base-uri 'self';
object-src 'none';
frame-ancestors 'none';
form-action 'self';
script-src 'self' 'sha256-Bjcdpkl0yUUkcvw+FOIVUWftrXA2UGfOXHGfYo0kXaM=';
style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
font-src 'self' https://fonts.gstatic.com data:;
img-src 'self' data: blob:;
connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com;
worker-src 'self';
manifest-src 'self';
media-src 'self';
frame-src 'none';
upgrade-insecure-requests;
report-uri /api/csp-report
```

### 1.3 Violation collector

`POST /api/csp-report` accepts the legacy `application/csp-report` shape and the Reporting API
`application/reports+json` array.

- Body limit: 8 KiB (route-local parser; parser errors are never echoed).
- Rate limit: 60 requests/minute per trusted client IP (`cspReportLimiter`), fail-closed on store
  errors with 503.
- Validation: only reports with a syntactically valid directive and a known disposition are
  accepted; arrays are capped at 20 entries.
- Logging: exactly `disposition=<enforce|report> directive=<name>`. Document URLs, blocked URLs,
  script samples, cookies, headers and bodies are never logged.
- Responses: `204` accepted, `400` invalid, `413` too large, `429` throttled.

### 1.4 Known limitations that still block enforcement

1. **`style-src 'unsafe-inline'` is still required.** React and Recharts set inline style
   attributes. Removing it needs a refactor or a nonce strategy.
2. **Enforcing mode is intentionally not implemented.** Promotion requires a reviewed change, not
   just an environment flag.
3. **Google Fonts adds two third-party origins.** Self-hosting would remove both.
4. **The hash is coupled to the inline script.** Any edit to `client/index.html` must update
   `CSP_INLINE_THEME_SHA256`; the unit test fails on drift.
5. **Staging validation is local only.** The report-only header was observed in the configured local
   staging-style run (Playwright + integration), not on a hosted staging domain.
6. **`upgrade-insecure-requests` only when HTTPS is end-to-end.** It is in the production policy, not
   the development one.

### 1.5 Staged rollout and rollback

| Stage | Change | Exit gate |
| --- | --- | --- |
| 0 (now) | `CSP_MODE` unset. No CSP header. | `npm test`, `npm run test:integration`, `npm run test:e2e` pass. |
| 1 | Set `CSP_MODE=report-only` in staging. | Header observed on HTML only; report endpoint receives real violations; no unexpected violation categories for login, lazy routes, charts, report download, PWA, push, language switch, Google Fonts. |
| 2 | Keep report-only on while fixing any violations. | Zero script-src violations in the staging report stream. |
| 3 | Implement and review an enforcing mode (new code change). | Full smoke + no console CSP errors for 24h in staging. |
| 4 | Enforce in production behind a feature flag / reverse-proxy setting. | Error budget and violation rate normal for 24–48h. |
| Rollback | Unset `CSP_MODE` / set `CSP_MODE=off` and restart. | App behaves exactly as before. |

### 1.6 Staging configuration

```bash
# Staging only. Leaves all other headers/behaviour unchanged.
CSP_MODE=report-only
# Optional override (defaults to /api/csp-report)
# CSP_REPORT_URI is fixed in server/csp.ts; no external collector is configured.
```

Do **not** set `CSP_MODE` in production until Stage 3/4 is reviewed; report-only is non-enforcing,
but the report endpoint would still receive traffic and should be dimensioned first.

## 2. Rate limiter in a multi-instance deployment

### 2.1 What is implemented

`server/rate-limit.ts` now selects one of two backends at import time:

| `RATE_LIMIT_BACKEND` | Backend | Use |
| --- | --- | --- |
| unset / `postgres` | `SharedRateLimiter` + `DrizzleRateLimitStore` | default for development, integration, production |
| `memory` | `RateLimiter` (in-memory) | unit tests and explicit local dev only; **throws in production** |

Unit tests run with `NODE_ENV=test`, which defaults to the deterministic memory backend. The real app
(development server, Playwright server, integration server, production) uses PostgreSQL.

### 2.2 Shared-store design (no new dependency)

Migration `migrations/012_v6_6_3_rate_limit_buckets.sql` adds:

```sql
CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket_key   TEXT        NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  hits         INTEGER     NOT NULL DEFAULT 0,
  expires_at   TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (bucket_key, window_start)
);
CREATE INDEX IF NOT EXISTS idx_rate_limit_buckets_expires
  ON rate_limit_buckets (expires_at);
```

Each attempt is one atomic upsert:

```sql
INSERT INTO rate_limit_buckets (bucket_key, window_start, hits, expires_at)
VALUES ($1, $2, 1, $3)
ON CONFLICT (bucket_key, window_start)
DO UPDATE SET hits = rate_limit_buckets.hits + 1
RETURNING hits;
```

PostgreSQL serialises the conflicting update, so independent app instances and concurrent requests
observe a single increasing counter. No read-then-write race exists.

- **Fixed windows.** `window_start = floor(now / windowMs) * windowMs`; the window expires naturally
  without a read of stale rows.
- **Bounded table.** `expires_at` is the window end. A janitor runs 15 seconds after boot and every
  10 minutes, deleting expired rows; all timers are `unref()`'d so tests exit normally.
- **Reset.** A successful login deletes the client's bucket. Reset failures are logged and do not
  weaken the limit.
- **Failure policy.** `tryRateLimit` converts a store error into `{ ok: false, code }` with a coarse,
  non-sensitive error code. Auth routes (login, forgot-password, verify/reset token) return **503**
  and log `failing closed`. Push-subscription throttling also fails closed. There is no in-memory
  fallback outside tests.
- **Trusted IPs.** `server/client-ip.ts` normalises IPv4-mapped addresses and uses only Express
  `req.ip`/socket address. `X-Forwarded-For` is never parsed by the limiter; production trusts exactly
  one proxy hop, development trusts none.
  **Infrastructure requirement:** run every `NODE_ENV=production` instance behind exactly one reverse proxy
  (TLS-terminating load balancer) and never expose the Node port directly. If clients
  can reach the process directly, they can spoof `X-Forwarded-For` and mint rate-limit buckets.
- **Bucket keys.** `<limiter>:ip:<addr>` or `<limiter>:user:<id>` plus `forgot:email:<normalised>`.
  No bodies, passwords or tokens are stored. Keys are **pseudonymous identifiers** (IP / normalised
  email), so treat `rate_limit_buckets` as personal data: restrict database access and keep the
  expiry cleanup running. Every row expires with its window.
- **Clock sync.** Fixed-window boundaries use wall-clock time; all app instances must use NTP so they
  agree on the window.

Affected policies (unchanged): login 10/15 min, forgot-password 5/hour per IP and per email,
verify-token 20/15 min, reset-password 10/15 min, push-subscription 30/hour per user, CSP reports
60/minute per IP.

### 2.3 Verification performed

1. Unit tests: window boundaries, per-key isolation, prune, reset, policy values, backend selection.
2. Integration tests on the isolated cluster:
   - two independent server processes share one counter (5 + 5 failures → the 11th is blocked on
     either instance, and exactly one database row holds every hit);
   - 20 concurrent logins allow exactly 10;
   - an expired window grants a fresh budget;
   - a successful login resets the shared budget;
   - spoofed `X-Forwarded-For` does not create a new bucket in development;
   - a server pointed at a missing database returns 503 and logs no credentials.
3. Migration 012 applied twice on the isolated test databases without error.
4. Rollback: stop the app, run `DROP TABLE rate_limit_buckets;`, and start with
   `RATE_LIMIT_BACKEND=postgres` — the app reports the store check at boot and auth fails closed
   until the table is restored. The table holds only pseudonymous limiter keys (IP / normalised
   email) with no credentials or request bodies.
5. Missing-migration case: a reachable database without table 012 returns `42P01` from the boot probe
   and login fails closed with 503 (covered by the Phase-3 integration suite).

The full Phase-3 hosted-staging checklist, production environment/infrastructure table and rollback
runbook are in `docs/staging-release-validation.md`. The audit also corrected the migration comment:
the bucket key can contain an IP or a normalised email, so it is pseudonymous personal data, not
"never personal data".
