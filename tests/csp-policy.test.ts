/**
 * Validation for the reviewed (but not deployed) CSP.
 *
 * These tests keep the policy honest against the real bundle requirements. They
 * do not enable the header: a separate integration test asserts that the running
 * app still sends no CSP.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  CSP_INLINE_THEME_SHA256,
  CSP_REPORT_ONLY_HEADER,
  buildCspPolicy,
} from "../server/csp-policy";

const root = process.cwd();

function directive(policy: string, name: string): string {
  const found = policy
    .split(";")
    .map((part) => part.trim())
    .find((part) => part === name || part.startsWith(`${name} `));
  assert.ok(found, `expected a ${name} directive`);
  return found;
}

test("the inline theme hash matches client/index.html", () => {
  const html = readFileSync(path.join(root, "client/index.html"), "utf8");
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(match, "client/index.html must contain the inline theme bootstrap");
  const hash = createHash("sha256").update(match![1], "utf8").digest("base64");
  assert.equal(CSP_INLINE_THEME_SHA256, `sha256-${hash}`);
});

test("production script-src uses the hash instead of unsafe-inline", () => {
  const policy = buildCspPolicy("production");
  const script = directive(policy, "script-src");
  assert.match(script, /'self'/);
  assert.ok(script.includes(`'${CSP_INLINE_THEME_SHA256}'`), "hash must be quoted");
  assert.doesNotMatch(script, /unsafe-inline/);
  assert.doesNotMatch(script, /unsafe-eval/);
  assert.doesNotMatch(script, /https?:/);
});

test("production policy covers fonts, styles, worker, manifest and blob images", () => {
  const policy = buildCspPolicy("production");

  assert.match(directive(policy, "style-src"), /fonts\.googleapis\.com/);
  assert.match(directive(policy, "style-src"), /unsafe-inline/);
  assert.match(directive(policy, "font-src"), /fonts\.gstatic\.com/);
  assert.match(directive(policy, "font-src"), /data:/);
  assert.match(directive(policy, "img-src"), /blob:/);
  assert.match(directive(policy, "worker-src"), /'self'/);
  assert.match(directive(policy, "manifest-src"), /'self'/);
  assert.match(directive(policy, "connect-src"), /'self'/);
  assert.match(directive(policy, "connect-src"), /fonts\.googleapis\.com/);
  assert.match(directive(policy, "connect-src"), /fonts\.gstatic\.com/);
  assert.doesNotMatch(directive(policy, "connect-src"), /ws:/);
  assert.match(policy, /upgrade-insecure-requests/);
  assert.match(directive(policy, "frame-ancestors"), /'none'/);
  assert.match(directive(policy, "object-src"), /'none'/);
});

test("development policy allows HMR but is not the production policy", () => {
  const dev = buildCspPolicy("development");
  assert.match(directive(dev, "script-src"), /unsafe-inline/);
  assert.match(directive(dev, "connect-src"), /ws:\/\//);
  assert.doesNotMatch(dev, /upgrade-insecure-requests/);
  assert.notEqual(dev, buildCspPolicy("production"));
});

test("no enforcing CSP header is hard-coded in the server", () => {
  const server = readFileSync(path.join(root, "server/index.ts"), "utf8");
  assert.doesNotMatch(server, /setHeader\(\s*["']Content-Security-Policy/);
  assert.doesNotMatch(server, /CSP_REPORT_ONLY_HEADER/);
  assert.equal(CSP_REPORT_ONLY_HEADER, "Content-Security-Policy-Report-Only");
});
