/**
 * TalkEasy 6.5.0 — source-level regression guards for the backend security fixes.
 *
 * These assert the structural contract of the routes without touching a
 * database: owner-scoped writes must include the authenticated userId in the
 * same WHERE clause as the resource id, and the access log must never capture
 * response bodies.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, p), "utf-8");

function between(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  assert.ok(from > -1, `expected to find ${start}`);
  const to = source.indexOf(end, from + start.length);
  assert.ok(to > from, `expected to find ${end} after ${start}`);
  return source.slice(from, to);
}

test("water deletion validates the id and deletes only the owner's row", () => {
  const routes = read("server/routes.ts");
  const handler = between(
    routes,
    'app.delete("/api/water-entries/:id"',
    "// Stress entries",
  );

  assert.match(handler, /parsePositiveInt\(req\.params\.id\)/);
  assert.match(
    handler,
    /and\(eq\(waterEntries\.id, id\), eq\(waterEntries\.userId, userId\)\)/,
    "delete must scope by both resource id and authenticated userId",
  );
  assert.match(handler, /res\.status\(404\)/, "missing / non-owned rows must return 404");
});

test("stress update validates the id and changes only interventionViewed", () => {
  const routes = read("server/routes.ts");
  const handler = between(
    routes,
    'app.patch("/api/stress-entries/:id"',
    "// Health daily records",
  );

  assert.match(handler, /parsePositiveInt\(req\.params\.id\)/);
  assert.match(handler, /parseInterventionUpdate\(req\.body\)/);
  assert.match(handler, /\.set\(\{ interventionViewed: update\.interventionViewed \}\)/);
  assert.doesNotMatch(handler, /\.set\(req\.body\)/);
  assert.match(
    handler,
    /and\(eq\(stressEntries\.id, id\), eq\(stressEntries\.userId, userId\)\)/,
    "update must scope by both resource id and authenticated userId",
  );
  assert.match(handler, /res\.status\(404\)/, "missing / non-owned rows must return 404");
});

test("report retrieval validates the id and only returns the owner's report", () => {
  const routes = read("server/routes.ts");
  const handler = between(
    routes,
    'app.get("/api/reports/:id"',
    "app.get(api.chat.list.path",
  );

  assert.match(handler, /parsePositiveInt\(req\.params\.id\)/);
  assert.match(
    handler,
    /and\(eq\(reports\.id, id\), eq\(reports\.userId, userId\)\)/,
    "report lookup must scope by both resource id and authenticated userId",
  );
  assert.match(handler, /res\.status\(404\)/, "missing / non-owned reports must return 404");
});

test("chat history verifies conversation ownership before reading messages", () => {
  const routes = read("server/routes.ts");
  const handler = between(
    routes,
    "app.get(api.chat.history.path",
    "app.post(api.chat.sendMessage.path",
  );

  assert.match(handler, /parsePositiveInt\(req\.params\.id\)/);
  assert.match(
    handler,
    /and\(eq\(conversations\.id, conversationId\), eq\(conversations\.userId, userId\)\)/,
    "conversation lookup must scope by both conversation id and authenticated userId",
  );

  const ownershipCheck = handler.indexOf("authorizeOwnedResource(conversation, userId)");
  const messageRead = handler.indexOf("from(messages)");
  assert.ok(ownershipCheck > -1, "ownership check must exist");
  assert.ok(messageRead > ownershipCheck, "messages must only be read after the ownership check");
});

test("chat send verifies conversation ownership before inserting a message", () => {
  const routes = read("server/routes.ts");
  const handler = between(
    routes,
    "app.post(api.chat.sendMessage.path",
    "app.get(api.history.emotional.path",
  );

  assert.match(handler, /parsePositiveInt\(req\.params\.id\)/);
  assert.match(
    handler,
    /and\(eq\(conversations\.id, id\), eq\(conversations\.userId, userId\)\)/,
    "conversation lookup must scope by both conversation id and authenticated userId",
  );
  assert.doesNotMatch(handler, /parseInt\(req\.params\.id\)/, "chat ids must use the strict parser");

  const ownershipCheck = handler.indexOf("authorizeOwnedResource(conversation, userId)");
  const firstInsert = handler.indexOf("db.insert(messages)");
  assert.ok(ownershipCheck > -1, "ownership check must exist");
  assert.ok(firstInsert > ownershipCheck, "messages must only be inserted after the ownership check");
});

test("login route throttles and resets the limiter without changing token flow", () => {
  const auth = read("server/auth.ts");
  const handler = between(
    auth,
    'app.post("/api/auth/login"',
    'app.post("/api/auth/refresh"',
  );

  assert.match(handler, /tryRateLimit\(loginLimiter, limitKey\)/);
  assert.match(handler, /res\.status\(429\)/);
  assert.match(handler, /res\.setHeader\("Retry-After"/);
  assert.match(handler, /loginLimiter\.reset\(limitKey\)/);
  assert.match(handler, /setAuthCookies\(res, accessToken, refreshToken\)/);
});

test("API logger records metadata only and never captures response bodies", () => {
  const index = read("server/index.ts");

  assert.match(index, /formatApiLogLine\(req\.method, path, res\.statusCode, Date\.now\(\) - start\)/);
  assert.doesNotMatch(index, /capturedJsonResponse/);
  assert.doesNotMatch(index, /res\.json = function/);
  assert.doesNotMatch(index, /JSON\.stringify\(capturedJsonResponse\)/);
  assert.doesNotMatch(index, /req\.originalUrl/);
});

test("baseline security headers and production proxy trust are configured", () => {
  const index = read("server/index.ts");

  assert.match(index, /app\.disable\("x-powered-by"\)/);
  for (const header of [
    "X-Content-Type-Options",
    "X-Frame-Options",
    "Referrer-Policy",
    "Permissions-Policy",
    "Cross-Origin-Opener-Policy",
    "Cross-Origin-Resource-Policy",
  ]) {
    assert.match(index, new RegExp(`res\\.setHeader\\("${header}"`), `missing ${header}`);
  }
  assert.match(index, /app\.set\("trust proxy", 1\)/);
  assert.match(index, /Strict-Transport-Security/);
});

test("preference save failures return 500, not a misleading 400", () => {
  const routes = read("server/routes.ts");
  const handler = between(
    routes,
    'app.put("/api/user-preferences"',
    "app.get(api.moods.list.path",
  );

  // Validation still returns a 400 with field details.
  assert.match(handler, /res\.status\(400\)\.json\(\{ message: "Invalid preference data"/);
  // Unexpected persistence errors must be a 500.
  assert.match(handler, /res\.status\(500\)\.json\(\{ message: "Failed to save user preferences"/);
});

test("preference writes are an atomic upsert on the unique user id", () => {
  const routes = read("server/routes.ts");
  const handler = between(
    routes,
    'app.put("/api/user-preferences"',
    "app.get(api.moods.list.path",
  );

  assert.match(handler, /\.onConflictDoUpdate\(\{ target: userPreferences\.userId, set: payload \}\)/);
  assert.match(handler, /\.returning\(\)/);
  // The read-then-insert/update branch is the race this replaced.
  assert.doesNotMatch(handler, /existing\s*\n?\s*\? await db\s*\n?\s*\.update/);
});

test("CSP rollout is report-only and gated, never enforcing", () => {
  const index = read("server/index.ts");
  const csp = read("server/csp.ts");
  const policy = read("server/csp-policy.ts");

  // The only CSP header the app may emit is the report-only one.
  assert.match(policy, /"Content-Security-Policy-Report-Only"/);
  assert.doesNotMatch(index, /res\.setHeader\(\s*["'`]Content-Security-Policy["'`]/);
  assert.doesNotMatch(csp, /["'`]Content-Security-Policy["'`]\s*[,;]/);

  // Off by default: an untouched production deployment sends neither header.
  assert.match(csp, /if \(value === "" \|\| value === "off"\) return "off"/);
  assert.match(index, /const cspConfig = loadCspConfig\(\)/);
  assert.match(index, /if \(shouldApplyCspHeader\(req\.method, req\.path, req\.headers\.accept\)\)/);

  // The report endpoint is mounted before the global JSON parser and has its
  // own bounded parser.
  assert.ok(
    index.indexOf("registerCspReportRoute(app)") < index.indexOf("app.use(express.json("),
  );
  const report = read("server/csp-report.ts");
  assert.match(report, /limit: CSP_REPORT_BODY_LIMIT/);
  assert.match(report, /cspReportLimiter/);
  assert.match(report, /failing closed/);
});

test("shared rate limiting is the production default and memory is rejected", () => {
  const limiter = read("server/rate-limit.ts");
  assert.match(limiter, /RATE_LIMIT_BACKEND/);
  assert.match(limiter, /RATE_LIMIT_BACKEND=memory is not allowed in production/);
  assert.match(limiter, /new DrizzleRateLimitStore\(\)/);
  const store = read("server/rate-limit-store.ts");
  assert.match(store, /onConflictDoUpdate/);
  assert.match(store, /hits: sql`\$\{rateLimitBuckets\.hits\} \+ 1`/);
  const auth = read("server/auth.ts");
  assert.match(auth, /failing closed/);
});

test("CSP report path strips URLs and samples from logs", () => {
  const report = read("server/csp-report.ts");
  assert.match(report, /directive=\$\{report\.directive\}/);
  assert.doesNotMatch(report, /console\.(log|warn|error)\([^)]*document/i);
  assert.doesNotMatch(report, /console\.(log|warn|error)\([^)]*blocked-uri/i);
  assert.doesNotMatch(report, /console\.(log|warn|error)\([^)]*script-sample/i);
});
