import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CSP_REPORT_PATH,
  cspEnvironment,
  cspReportOnlyHeaderValue,
  resolveCspConfig,
  resolveCspMode,
  shouldApplyCspHeader,
} from "../server/csp";
import { normalizeCspReportPayload } from "../server/csp-report";
import { buildCspPolicy } from "../server/csp-policy";

function withEnv<T>(vars: Record<string, string | undefined>, run: () => T): T {
  const previous = new Map<string, string | undefined>();
  for (const [key, value] of Object.entries(vars)) {
    previous.set(key, process.env[key]);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    return run();
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("CSP mode stays off unless report-only is explicitly configured", () => {
  assert.equal(resolveCspMode(undefined), "off");
  assert.equal(resolveCspMode(""), "off");
  assert.equal(resolveCspMode("off"), "off");
  assert.equal(resolveCspMode(" OFF "), "off");
  assert.equal(resolveCspMode("report-only"), "report-only");
  assert.equal(resolveCspMode("REPORT-ONLY"), "report-only");

  // Enforcing is not implemented; a typo must fail loudly rather than silently
  // shipping a policy nobody reviewed.
  assert.throws(() => resolveCspMode("enforce"), /Unsupported CSP_MODE/);
  assert.throws(() => resolveCspMode("report"), /Unsupported CSP_MODE/);
});

test("CSP config is null when off and report-only otherwise", () => {
  assert.equal(resolveCspConfig(undefined, "production"), null);
  assert.equal(resolveCspConfig("off", "production"), null);

  const staging = resolveCspConfig("report-only", "development");
  assert.ok(staging);
  assert.equal(staging.headerName, "Content-Security-Policy-Report-Only");
  assert.match(staging.headerValue, new RegExp(`report-uri ${CSP_REPORT_PATH.replace("/", "\\/")}`));

  const production = resolveCspConfig("report-only", "production");
  assert.ok(production);
  const scriptDirective = production.headerValue
    .split("; ")
    .find((directive) => directive.startsWith("script-src"));
  assert.ok(scriptDirective);
  assert.doesNotMatch(scriptDirective!, /'unsafe-inline'|'unsafe-eval'/);
  assert.match(production.headerValue, /script-src 'self' 'sha256-/);
});

test("CSP header applies to HTML navigations only", () => {
  assert.equal(shouldApplyCspHeader("GET", "/", "text/html,application/xhtml+xml"), true);
  assert.equal(shouldApplyCspHeader("HEAD", "/dashboard", "text/html"), true);
  assert.equal(shouldApplyCspHeader("GET", "/", "*/*"), false);
  assert.equal(shouldApplyCspHeader("POST", "/", "text/html"), false);
  assert.equal(shouldApplyCspHeader("GET", "/api/auth/user", "text/html"), false);
  assert.equal(shouldApplyCspHeader("GET", "/dashboard", "text/html;q=0.9"), true);
});

test("environment selection uses the strict policy only for production builds", () => {
  assert.equal(cspEnvironment("production"), "production");
  assert.equal(cspEnvironment("development"), "development");
  assert.equal(cspEnvironment(undefined), "development");
  assert.match(cspReportOnlyHeaderValue("production"), /upgrade-insecure-requests/);
  assert.doesNotMatch(cspReportOnlyHeaderValue("development"), /upgrade-insecure-requests/);
});

test("production policy never weakens script-src with unsafe directives", () => {
  const policy = buildCspPolicy("production");
  const scriptSrc = policy.split("; ").find((directive) => directive.startsWith("script-src"));
  assert.ok(scriptSrc);
  assert.doesNotMatch(scriptSrc!, /unsafe-inline|unsafe-eval/);
});

test("legacy CSP reports expose only directive and disposition", () => {
  const reports = normalizeCspReportPayload({
    "csp-report": {
      "document-uri": "https://app.example/reset?token=SECRET",
      "effective-directive": "script-src-elem",
      "script-sample": "COOKIE=SECRET",
      disposition: "report",
    },
  });
  assert.deepEqual(reports, [{ directive: "script-src-elem", disposition: "report" }]);
});

test("Reporting API arrays are accepted up to a bounded size", () => {
  const reports = normalizeCspReportPayload([
    { type: "csp-violation", body: { effectiveDirective: "img-src", disposition: "report" } },
    { type: "csp-violation", body: { effective_directive: "font-src", disposition: "report" } },
    { type: "other", body: { effectiveDirective: "ignored" } },
  ]);
  assert.deepEqual(reports, [
    { directive: "img-src", disposition: "report" },
    { directive: "font-src", disposition: "report" },
  ]);

  assert.deepEqual(normalizeCspReportPayload([]), []);
  assert.deepEqual(
    normalizeCspReportPayload(
      Array.from({ length: 21 }, () => ({
        type: "csp-violation",
        body: { effectiveDirective: "img-src" },
      })),
    ),
    [],
  );
});

test("malformed or unknown CSP payloads are rejected", () => {
  assert.deepEqual(normalizeCspReportPayload(undefined), []);
  assert.deepEqual(normalizeCspReportPayload(null), []);
  assert.deepEqual(normalizeCspReportPayload("string"), []);
  assert.deepEqual(normalizeCspReportPayload({ hello: "world" }), []);
  assert.deepEqual(normalizeCspReportPayload({ "csp-report": null }), []);
  assert.deepEqual(normalizeCspReportPayload({ "csp-report": { disposition: "report" } }), []);
  assert.deepEqual(
    normalizeCspReportPayload({ "csp-report": { "effective-directive": "bad directive!" } }),
    [],
  );
  assert.deepEqual(
    normalizeCspReportPayload([{ type: "csp-violation", body: null }]),
    [],
  );
});

test("rate limiting uses a deterministic in-memory backend in tests", async () => {
  const { selectedRateLimitBackend } = await import("../server/rate-limit");
  assert.equal(
    withEnv({ NODE_ENV: "test", RATE_LIMIT_BACKEND: undefined }, () =>
      selectedRateLimitBackend(),
    ),
    "memory",
  );
  assert.equal(
    withEnv({ NODE_ENV: "production", RATE_LIMIT_BACKEND: undefined }, () =>
      selectedRateLimitBackend(),
    ),
    "postgres",
  );
  assert.throws(
    () =>
      withEnv({ NODE_ENV: "production", RATE_LIMIT_BACKEND: "memory" }, () =>
        selectedRateLimitBackend(),
      ),
    /not allowed in production/,
  );
  assert.throws(
    () =>
      withEnv({ NODE_ENV: "development", RATE_LIMIT_BACKEND: "redis" }, () =>
        selectedRateLimitBackend(),
      ),
    /Unsupported RATE_LIMIT_BACKEND/,
  );
});
