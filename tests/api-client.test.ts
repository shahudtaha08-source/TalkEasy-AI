import { test } from "node:test";
import assert from "node:assert/strict";
import { isNoRefreshPath, shouldAttemptTokenRefresh } from "../client/src/lib/api-client";

test("401 responses on authenticated endpoints trigger a token refresh", () => {
  assert.equal(shouldAttemptTokenRefresh("/api/user-preferences", 401), true);
  assert.equal(shouldAttemptTokenRefresh("/api/auth/user", 401), true);
  assert.equal(shouldAttemptTokenRefresh("http://localhost:5000/api/user-preferences", 401), true);
});

test("only 401 responses trigger a refresh", () => {
  assert.equal(shouldAttemptTokenRefresh("/api/user-preferences", 200), false);
  assert.equal(shouldAttemptTokenRefresh("/api/user-preferences", 403), false);
  assert.equal(shouldAttemptTokenRefresh("/api/user-preferences", 500), false);
});

test("auth endpoints never attempt a refresh retry", () => {
  for (const path of [
    "/api/auth/login",
    "/api/auth/register",
    "/api/auth/refresh",
    "/api/auth/forgot-password",
    "/api/auth/reset-password",
    "/api/auth/logout",
    "/api/logout",
    "/api/login",
  ]) {
    assert.equal(isNoRefreshPath(path), true, `${path} must be excluded`);
    assert.equal(shouldAttemptTokenRefresh(path, 401), false, `${path} must not refresh`);
  }
});

test("auth endpoint matching uses the pathname, not query strings", () => {
  assert.equal(isNoRefreshPath("http://localhost/api/auth/login?next=/dashboard"), true);
  assert.equal(
    shouldAttemptTokenRefresh("http://localhost/api/user-preferences?scope=all", 401),
    true,
  );
});
