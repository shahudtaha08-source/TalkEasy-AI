import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parsePositiveInt,
  authorizeOwnedResource,
  parseInterventionUpdate,
} from "../server/security";
import { formatApiLogLine, normalizeApiLogPath } from "../server/api-log";
import { loginLimiter } from "../server/rate-limit";

test("parsePositiveInt accepts only positive integer IDs", () => {
  assert.equal(parsePositiveInt("1"), 1);
  assert.equal(parsePositiveInt("42"), 42);
  assert.equal(parsePositiveInt(7), 7);

  for (const invalid of ["0", "-1", "1.5", "abc", "", "  ", "1e3", null, undefined, 0, -5, 1.2, Number.NaN]) {
    assert.equal(parsePositiveInt(invalid), null, `expected null for ${String(invalid)}`);
  }
});

test("owner-scoped resources are visible only to their owner", () => {
  // Water, stress, report and conversation rows all carry a userId.
  const resource = { id: 9, userId: "owner-1" };
  assert.equal(authorizeOwnedResource(resource, "owner-1").allowed, true);

  // Non-owner must receive the same 404 path as a missing row.
  assert.equal(authorizeOwnedResource(resource, "owner-2").allowed, false);
  assert.equal(authorizeOwnedResource(undefined, "owner-1").allowed, false);
  assert.equal(authorizeOwnedResource(resource, undefined).allowed, false);
});

test("chat conversation ownership is enforced before message access", () => {
  const conversation = { id: 3, userId: "owner-1" };
  assert.equal(authorizeOwnedResource(conversation, "owner-1").allowed, true);
  assert.equal(authorizeOwnedResource(conversation, "attacker").allowed, false);
  assert.equal(authorizeOwnedResource(null, "owner-1").allowed, false);
});

test("stress updates accept only a boolean interventionViewed", () => {
  assert.deepEqual(parseInterventionUpdate({ interventionViewed: true }), {
    valid: true,
    interventionViewed: true,
  });
  assert.deepEqual(parseInterventionUpdate({ interventionViewed: false }), {
    valid: true,
    interventionViewed: false,
  });

  // Extra fields in the body must not be carried into the update payload.
  assert.deepEqual(
    parseInterventionUpdate({ interventionViewed: true, level: "High", userId: "other-user" }),
    { valid: true, interventionViewed: true },
  );

  for (const body of [
    {},
    { interventionViewed: "true" },
    { interventionViewed: 1 },
    { interventionViewed: null },
    null,
    [],
    "interventionViewed=true",
  ]) {
    assert.equal(parseInterventionUpdate(body).valid, false);
  }
});

test("login throttle allows 10 attempts per 15 minutes, then blocks", () => {
  const key = "test:login:throttle";
  loginLimiter.reset(key);
  const start = 5_000_000;

  for (let i = 0; i < 10; i += 1) {
    const result = loginLimiter.check(key, start + i);
    assert.equal(result.allowed, true, `attempt ${i + 1} should be allowed`);
  }

  const blocked = loginLimiter.check(key, start + 10);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.ok(blocked.retryAfterSeconds > 0);

  // The window is 15 minutes: a later attempt is allowed again.
  const afterWindow = loginLimiter.check(key, start + 15 * 60 * 1000 + 1);
  assert.equal(afterWindow.allowed, true);

  loginLimiter.reset(key);
});

test("successful login reset clears the failed-attempt budget", () => {
  const key = "test:login:reset";
  loginLimiter.reset(key);

  for (let i = 0; i < 10; i += 1) loginLimiter.check(key, 9_000 + i);
  assert.equal(loginLimiter.check(key, 9_010).allowed, false);

  loginLimiter.reset(key);
  assert.equal(loginLimiter.check(key, 9_011).allowed, true);

  loginLimiter.reset(key);
});

test("API access log line contains only method, path, status and duration", () => {
  const line = formatApiLogLine(
    "POST",
    "/api/auth/login?email=user@example.com&password=super-secret",
    401,
    12,
  );

  assert.equal(line, "POST /api/auth/login 401 in 12ms");
  assert.ok(!line.includes("super-secret"));
  assert.ok(!line.includes("user@example.com"));
  assert.ok(!line.includes("?"));
});

test("API log path normalisation drops query strings and fragments", () => {
  assert.equal(normalizeApiLogPath("/api/reports?token=abc"), "/api/reports");
  assert.equal(normalizeApiLogPath("/api/reports#section"), "/api/reports");
  assert.equal(normalizeApiLogPath("/api/reports?token=abc#section"), "/api/reports");
  assert.equal(normalizeApiLogPath(""), "/");
});
