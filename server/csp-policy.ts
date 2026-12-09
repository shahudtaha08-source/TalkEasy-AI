/**
 * Reviewed Content-Security-Policy definitions.
 *
 * These definitions are consumed only through `server/csp.ts`, which can emit
 * the **non-enforcing** `Content-Security-Policy-Report-Only` header when the
 * operator sets `CSP_MODE=report-only`. No enforcing path exists. The policy is
 * unit-tested against the real app requirements (inline theme bootstrap, Google
 * Fonts, PWA worker, blob downloads, Vite HMR); the staged rollout and rollback
 * are documented in `docs/deployment-readiness.md`.
 */

/** SHA-256 of the inline theme bootstrap in `client/index.html` (and the build output). */
export const CSP_INLINE_THEME_SHA256 =
  "sha256-Bjcdpkl0yUUkcvw+FOIVUWftrXA2UGfOXHGfYo0kXaM=";

export type CspEnvironment = "production" | "development";

function quoteHash(hash: string): string {
  return `'${hash}'`;
}

/**
 * Build the policy string for the requested environment.
 *
 * Production deliberately does not use `'unsafe-inline'` for scripts: the only
 * inline script is the pre-paint theme bootstrap and it is allowed by hash. In
 * development Vite injects an inline React-refresh preamble and opens a
 * WebSocket, so the dev policy is broader and must never be served in
 * production.
 */
export function buildCspPolicy(environment: CspEnvironment): string {
  const isProduction = environment === "production";

  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    isProduction
      ? `script-src 'self' ${quoteHash(CSP_INLINE_THEME_SHA256)}`
      : "script-src 'self' 'unsafe-inline'",
    // Google Fonts stylesheet + Recharts/React inline style attributes.
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    // Blob URLs are used for the report download; data: for inline assets.
    "img-src 'self' data: blob:",
    isProduction
      ? "connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com"
      : "connect-src 'self' ws://127.0.0.1:* ws://localhost:* http://127.0.0.1:* http://localhost:*",
    // PWA service worker (`/sw.js`) and its manifest.
    "worker-src 'self'",
    "manifest-src 'self'",
    "media-src 'self'",
    "frame-src 'none'",
  ];

  if (isProduction) {
    // Only safe when the browser-facing origin is HTTPS end-to-end.
    directives.push("upgrade-insecure-requests");
  }

  return directives.join("; ");
}

/** Header name used during the staged report-only rollout. */
export const CSP_REPORT_ONLY_HEADER = "Content-Security-Policy-Report-Only";
