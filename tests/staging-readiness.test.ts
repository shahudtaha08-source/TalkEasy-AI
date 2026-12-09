/**
 * Phase 3 — staging-release guards.
 *
 * These tests do not enable any security control. They pin the defaults that
 * the hosted-staging checklist depends on, and prove the migration/runbook is
 * still safe to apply. They deliberately read the same source files that ship,
 * so a future "helpful" change cannot silently turn CSP on in production or
 * make migration 012 destructive.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { resolveCspConfig, resolveCspMode } from "../server/csp";
import { buildCspPolicy } from "../server/csp-policy";
import { verifyRateLimitStore, type AnyRateLimiter } from "../server/rate-limit";

const root = process.cwd();
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

function directive(policy: string, name: string): string {
  const found = policy
    .split(";")
    .map((part) => part.trim())
    .find((part) => part === name || part.startsWith(`${name} `));
  assert.ok(found, `expected a ${name} directive`);
  return found;
}

test("staging CSP stays opt-in, report-only and non-enforcing", () => {
  // An untouched production deployment (the common case) sends nothing.
  assert.equal(resolveCspConfig(undefined, "production"), null);
  assert.equal(resolveCspConfig("", "production"), null);
  assert.equal(resolveCspConfig("off", "production"), null);

  const staging = resolveCspConfig("report-only", "production");
  assert.ok(staging);
  assert.equal(staging.headerName, "Content-Security-Policy-Report-Only");
  assert.match(staging.headerValue, /report-uri \/api\/csp-report/);

  // The strict production policy is used by a NODE_ENV=production staging box.
  const scriptSrc = directive(staging.headerValue, "script-src");
  assert.match(scriptSrc, /'self'/);
  assert.match(scriptSrc, /'sha256-/);
  assert.doesNotMatch(scriptSrc, /'unsafe-inline'|'unsafe-eval'/);

  // There is no enforcing mode to select, even by typo.
  assert.throws(() => resolveCspMode("enforce"), /Unsupported CSP_MODE/);
  assert.throws(() => resolveCspMode("true"), /Unsupported CSP_MODE/);
});

test("no enforcing Content-Security-Policy header is set anywhere in the server", () => {
  for (const file of [
    "server/index.ts",
    "server/csp.ts",
    "server/csp-report.ts",
    "server/csp-policy.ts",
  ]) {
    const source = read(file);
    assert.doesNotMatch(
      source,
      /setHeader\(\s*["'`]Content-Security-Policy(?!-Report-Only)["'`]/,
      `${file} must not hard-code an enforcing CSP header`,
    );
  }
});

test("CSP report intake is mounted before the global JSON body parser", () => {
  const source = read("server/index.ts");
  const reportRoute = source.indexOf("registerCspReportRoute(app)");
  const globalParser = source.indexOf("app.use(express.json(");
  assert.ok(reportRoute >= 0, "the report route must be registered");
  assert.ok(globalParser >= 0, "the global JSON parser must exist");
  assert.ok(
    reportRoute < globalParser,
    "the 8 KiB CSP report parser must run before the global body parser",
  );
});

test("migration 012 remains additive, idempotent and time-bounded", () => {
  const sql = read("migrations/012_v6_6_3_rate_limit_buckets.sql");

  assert.match(sql, /CREATE TABLE IF NOT EXISTS rate_limit_buckets/);
  assert.match(sql, /bucket_key\s+TEXT\s+NOT NULL/);
  assert.match(sql, /window_start\s+TIMESTAMPTZ\s+NOT NULL/);
  assert.match(sql, /expires_at\s+TIMESTAMPTZ\s+NOT NULL/);
  assert.match(sql, /PRIMARY KEY \(bucket_key, window_start\)/);
  assert.match(sql, /CREATE INDEX IF NOT EXISTS idx_rate_limit_buckets_expires/);

  // No destructive or data-rewriting statement may appear in this migration.
  assert.doesNotMatch(sql, /\b(DROP|TRUNCATE|DELETE|UPDATE|INSERT)\b/i);
  assert.doesNotMatch(sql, /\bALTER\s+TABLE\b/i);

  // The key can contain an IP or a normalised email, so the comment must not
  // claim it is never personal data.
  assert.doesNotMatch(sql, /never personal data/i);
  assert.match(sql, /pseudonymous/i);
});

test("the boot probe converts a missing table into a safe failure code", async () => {
  const failing = {
    check: async () => {
      throw new Error("check must not be called by the boot probe");
    },
    reset: async () => undefined,
    prune: async () => {
      const error = new Error('relation "rate_limit_buckets" does not exist');
      (error as { code?: string }).code = "42P01";
      throw error;
    },
  } as unknown as AnyRateLimiter;

  const status = await verifyRateLimitStore(failing);
  assert.equal(status.ok, false);
  assert.equal(status.code, "42P01");
  assert.equal(status.backend, "memory"); // NODE_ENV=test selection
});

test("staging and deployment docs keep the required runbook entries", () => {
  const readiness = read("docs/deployment-readiness.md");
  const staging = read("docs/staging-release-validation.md");
  const envExample = read(".env.example");

  for (const needle of [
    "CSP_MODE=report-only",
    "RATE_LIMIT_BACKEND=postgres",
    "rate_limit_buckets",
    "Rollback",
    "exactly one reverse proxy",
  ]) {
    assert.ok(readiness.includes(needle), `deployment-readiness.md must document: ${needle}`);
  }

  for (const needle of [
    "hosted",
    "CSP_MODE=report-only",
    "Content-Security-Policy-Report-Only",
    "GO / NO-GO",
  ]) {
    assert.ok(staging.includes(needle), `staging-release-validation.md must document: ${needle}`);
  }

  assert.match(envExample, /CSP_MODE=/);
  assert.match(envExample, /RATE_LIMIT_BACKEND=/);
});
