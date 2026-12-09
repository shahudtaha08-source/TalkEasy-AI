# CSP Evaluation (report-only, opt-in)

_Date: 2026-12-09_
_Status: **no enforcing Content-Security-Policy exists.** An opt-in
`Content-Security-Policy-Report-Only` header is implemented behind `CSP_MODE=report-only` and is off
by default._

## Current state

`server/index.ts` sets:

```
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=(self)
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Resource-Policy: same-origin
Strict-Transport-Security: max-age=15552000; includeSubDomains   (production only)
```

There is intentionally **no enforcing** `Content-Security-Policy` header. With the default
(`CSP_MODE` unset) neither CSP header is sent. Setting `CSP_MODE=report-only` sends the non-enforcing
`Content-Security-Policy-Report-Only` header on HTML navigations only and reports violations to
`/api/csp-report`. Integration tests cover both the default-absent and report-only-present cases.

## What the app loads

| Resource | Where it comes from | CSP directive affected |
| --- | --- | --- |
| App bundles / CSS | same origin, hashed Vite assets | `script-src`, `style-src` |
| Inline theme bootstrap | inline `<script>` in `client/index.html` | `script-src` |
| Google Fonts stylesheet | `https://fonts.googleapis.com` | `style-src` |
| Google Fonts files | `https://fonts.gstatic.com` | `font-src` |
| Icons / images | same origin + possible `data:`/`blob:` | `img-src` |
| API calls | same origin (`/api/*`) | `connect-src` |
| Vite HMR (development only) | `ws://127.0.0.1:<port>` | `connect-src` |
| Service worker | same origin `/sw.js` | `worker-src` |
| Report download | `URL.createObjectURL(new Blob(...))` | download/navigation; verify |
| Web Push | browser push service (not a page fetch) | not normally constrained by `connect-src` |

There are no third-party iframes or external analytics scripts in the client source. The only
third-party runtime dependency observed is Google Fonts.

## Proposed production policy (report-only first)

The policy is implemented as `buildCspPolicy("production")` in `server/csp-policy.ts`, wired through
`server/csp.ts`, and validated by `tests/csp-policy.test.ts`, `tests/csp.test.ts`, the integration CSP
suite and `e2e/csp-hardening.spec.ts`. Report-only is opt-in; enforcement is **not implemented**. Full
evidence, rollout gates and rollback are in `docs/deployment-readiness.md`.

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
upgrade-insecure-requests
```

### Why these allowances

- **`script-src` hash** allows the pre-paint theme bootstrap in `client/index.html` without
  `'unsafe-inline'`. The SHA-256 was computed from both the source and the built
  `dist/public/index.html`; if the inline script changes, the unit test fails and the hash must be
  updated. Vite leaves the inline script intact in the production build.
- **`style-src 'unsafe-inline'`** is required by React/Recharts inline `style` attributes and the
  Google Fonts stylesheet. CSP nonces do not cover style attributes, so this is hard to remove
  without a large refactor.
- **`font-src` / `connect-src` font origins** are required by the Google Fonts `<link>` and
  `<link rel="preconnect">`.
- **`img-src data: blob:`** covers inline/data images and generated assets.
- **`worker-src 'self'`** covers the PWA service worker.
- **`upgrade-insecure-requests`** is safe only when the app is served over HTTPS end-to-end; it is
  omitted from the development policy.

## Known incompatibilities / open questions

1. **Vite development mode.** Vite injects an inline React-refresh preamble and uses a WebSocket
   for HMR. A strict policy breaks `npm run dev` unless the dev policy adds `'unsafe-inline'` and
   `ws://127.0.0.1:*` to `connect-src`. Recommendation: send CSP only in production, or maintain a
   separate development policy.
2. **Inline theme script.** It is allowed by the SHA-256 constant in `server/csp-policy.ts`. The hash
   was verified against both `client/index.html` and `dist/public/index.html`; the unit test fails if
   they diverge. Moving the script to an external file remains an option and would remove the hash
   maintenance.
3. **Google Fonts.** Adds two third-party origins. A stricter option is self-hosting the font files
   (removes both `fonts.googleapis.com` and `fonts.gstatic.com`).
4. **Blob report download.** Exercised in a real browser under the report-only policy; downloads are
   not blocked by `default-src`.
5. **Service worker + push.** `worker-src 'self'` and the manifest are exercised in a real browser
   (register/activate + manifest fetch); installed-PWA push remains a manual staging check.
6. **`frame-ancestors 'none'`** duplicates `X-Frame-Options: DENY`; keep both during the transition.
7. **Report collection.** `/api/csp-report` now exists: same-origin, 8 KiB cap, per-IP rate limit,
   metadata-only logging. No third-party collector is configured.

## Rollout plan (recommended)

1. Ship **Report-Only** in a staging deployment (`CSP_MODE=report-only`) with the same-origin report
   collector and no `upgrade-insecure-requests` until HTTPS is confirmed.
2. Exercise: login, dashboard, every lazy route, charts, report download, PWA install, service
   worker update, push notification, language switch, and Google Fonts fallback.
3. Keep the verified inline-script hash (current module) **or** move the theme bootstrap to an
   external hashed script; either way, never add `'unsafe-inline'` to production `script-src`.
4. Consider self-hosting fonts and removing the Google origins.
5. Promote to enforcing **only after** a clean violation report and a second review — enforcing mode
   must be implemented deliberately; no environment flag can turn it on today.
6. Integration tests now cover both the default-absent and report-only-present header; update them
   again only when an enforcing mode is reviewed.

## Decision

**No enforcing CSP was deployed.** Report-only is implemented, opt-in and tested locally; the
production default remains unchanged. Enforcing it without the staging report phase risks breaking
fonts, the PWA service worker, or report downloads.
