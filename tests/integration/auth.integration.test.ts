import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import {
  apiClient,
  integrationDatabaseUrl,
  startTestServer,
  type ApiClient,
  type TestServer,
} from "./harness.ts";

const { Client } = pg;

let server: TestServer;
let anonymous: ApiClient;

function uniqueEmail(prefix: string): string {
  return `${prefix}-${randomUUID().slice(0, 8)}@example.test`;
}

const password = "Integration-password-123";

/** Runs a statement on the isolated integration database. */
async function withDb<T>(run: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: integrationDatabaseUrl() });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

function databaseUrlWithName(name: string): string {
  assert.match(name, /^[a-z0-9_]+$/);
  const url = new URL(integrationDatabaseUrl());
  url.pathname = `/${name}`;
  return url.toString();
}

async function withAdminDb<T>(run: (client: pg.Client) => Promise<T>): Promise<T> {
  const url = new URL(integrationDatabaseUrl());
  url.pathname = "/postgres";
  const client = new Client({ connectionString: url.toString() });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

/** Creates an empty (schema-less) database on the isolated cluster. */
async function recreateEmptyDatabase(name: string): Promise<void> {
  assert.match(name, /^[a-z0-9_]+$/);
  await withAdminDb(async (client) => {
    await client.query(`drop database if exists "${name}" with (force)`);
    await client.query(`create database "${name}"`);
  });
}

async function dropDatabase(name: string): Promise<void> {
  assert.match(name, /^[a-z0-9_]+$/);
  await withAdminDb((client) =>
    client.query(`drop database if exists "${name}" with (force)`),
  );
}

/** Clears shared login buckets so each test starts from a known budget. */
async function resetLoginBuckets(): Promise<void> {
  await withDb((client) =>
    client.query("delete from rate_limit_buckets where bucket_key like 'login:ip:%'"),
  );
}

async function badLogin(baseUrl: string, forwardedFor?: string): Promise<Response> {
  return fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(forwardedFor ? { "X-Forwarded-For": forwardedFor } : {}),
    },
    body: JSON.stringify({ email: uniqueEmail("bruteforce"), password: "wrong-password" }),
  });
}

/** Checks a status without consuming the body (callers still need to parse it). */
async function expectStatus(response: Response, status: number): Promise<void> {
  if (response.status !== status) {
    assert.fail(`expected HTTP ${status}, got ${response.status}: ${await response.text()}`);
  }
}

async function register(client: ApiClient, prefix: string) {
  const response = await client.post("/api/auth/register", {
    email: uniqueEmail(prefix),
    password,
    firstName: prefix,
    lastName: "Test",
    ageGroup: "Young Adult (20-35)",
    preferredLanguage: "English",
  });
  await expectStatus(response, 201);
  return client.json<{ id: string; email: string }>(response);
}

before(async () => {
  server = await startTestServer(5058);
  anonymous = apiClient(server.baseUrl);
});

after(async () => {
  await server?.stop();
});

describe("authentication and refresh", () => {
  test("registration sets httpOnly access and refresh cookies", async () => {
    const client = apiClient(server.baseUrl);
    const user = await register(client, "auth");
    assert.ok(client.cookies.get("talkeasy_access"));
    assert.ok(client.cookies.get("talkeasy_refresh"));

    const me = await client.get("/api/auth/user");
    assert.equal(me.status, 200);
    assert.equal((await client.json(me)).id, user.id);
  });

  test("anonymous requests to private resources are rejected", async () => {
    for (const path of [
      "/api/auth/user",
      "/api/moods",
      "/api/water-entries",
      "/api/sleep-entries",
      "/api/user-preferences",
      "/api/reports",
      "/api/conversations",
    ]) {
      const response = await anonymous.get(path);
      assert.equal(response.status, 401, `${path} should require auth`);
    }
  });

  test("refresh rotates cookies and keeps the session valid", async () => {
    const client = apiClient(server.baseUrl);
    const user = await register(client, "refresh");
    const accessBefore = client.cookies.get("talkeasy_access");
    const refreshBefore = client.cookies.get("talkeasy_refresh");
    assert.ok(accessBefore && refreshBefore);

    const refresh = await client.post("/api/auth/refresh", {});
    await expectStatus(refresh, 200);
    assert.equal((await client.json(refresh)).id, user.id);
    assert.ok(client.cookies.get("talkeasy_access"));
    assert.ok(client.cookies.get("talkeasy_refresh"));

    const me = await client.get("/api/auth/user");
    assert.equal(me.status, 200);
  });

  test("an invalid refresh cookie is rejected", async () => {
    const client = apiClient(server.baseUrl);
    client.setCookie("talkeasy_refresh", "not-a-real-token");
    const refresh = await client.post("/api/auth/refresh", {});
    assert.equal(refresh.status, 401);
  });

  test("logout clears both cookies", async () => {
    const client = apiClient(server.baseUrl);
    await register(client, "logout");
    const logout = await client.post("/api/auth/logout", {});
    assert.equal(logout.status, 200);
    assert.equal(client.cookies.get("talkeasy_access"), undefined);
    assert.equal(client.cookies.get("talkeasy_refresh"), undefined);
    const me = await client.get("/api/auth/user");
    assert.equal(me.status, 401);
  });
});

describe("cross-user authorization", () => {
  const today = new Date().toISOString().slice(0, 10);
  let alice: ApiClient;
  let bob: ApiClient;

  before(async () => {
    alice = apiClient(server.baseUrl);
    bob = apiClient(server.baseUrl);
    await register(alice, "alice");
    await register(bob, "bob");
  });

  test("records created by one user are invisible to another", async () => {
    const water = await alice.post("/api/water-entries", { amountMl: 500, date: today });
    await expectStatus(water, 201);

    const mood = await alice.post("/api/moods", { mood: "calm", notes: "private", date: today });
    await expectStatus(mood, 201);

    const sleep = await alice.post("/api/sleep-entries", {
      nightSleep: 7.5,
      nap: 0.5,
      totalSleep: 8,
      date: today,
    });
    await expectStatus(sleep, 201);
    // Fractional hours must survive the round-trip (migration 011).
    assert.equal((await alice.json(sleep)).nightSleep, 7.5);

    const stress = await alice.post("/api/stress-entries", {
      level: "Moderate",
      score: 6,
      note: "private",
      date: today,
    });
    await expectStatus(stress, 201);

    const health = await alice.post("/api/health-daily-records", {
      date: today,
      sleepHours: 7.5,
      waterMl: 500,
      mood: "calm",
    });
    await expectStatus(health, 201);
    const healthRecord = await alice.json(health);
    assert.equal(healthRecord.isDemo, false);

    for (const path of [
      "/api/water-entries",
      "/api/moods",
      "/api/sleep-entries",
      "/api/stress-entries",
      "/api/health-daily-records",
    ]) {
      const response = await bob.get(path);
      assert.equal(response.status, 200, path);
      assert.deepEqual(await bob.json(response), [], `${path} leaked another user's rows`);
    }

    const aliceWater = await alice.json<any[]>(await alice.get("/api/water-entries"));
    assert.equal(aliceWater.length, 1);
    assert.equal(aliceWater[0].amountMl, 500);
  });

  test("mutating another user's records by id returns 404", async () => {
    const aliceWater = await alice.json<any[]>(await alice.get("/api/water-entries"));
    const aliceStress = await alice.json<any[]>(await alice.get("/api/stress-entries"));
    assert.ok(aliceWater[0]?.id);
    assert.ok(aliceStress[0]?.id);

    const deleteWater = await bob.delete(`/api/water-entries/${aliceWater[0].id}`);
    assert.equal(deleteWater.status, 404);

    const patchStress = await bob.patch(`/api/stress-entries/${aliceStress[0].id}`, {
      interventionViewed: true,
    });
    assert.equal(patchStress.status, 404);

    // The owner's records are untouched.
    const stillThere = await alice.json<any[]>(await alice.get("/api/water-entries"));
    assert.equal(stillThere.length, 1);
  });

  test("reports and conversations are owner-scoped", async () => {
    const report = await alice.post("/api/reports", {
      type: "weekly",
      title: "Alice private report",
      periodStart: "2026-01-01",
      periodEnd: "2026-01-07",
      summaryJson: "{}",
    });
    await expectStatus(report, 201);
    const reportId = (await alice.json(report)).id;

    const conversation = await alice.post("/api/conversations", { title: "Alice private chat" });
    await expectStatus(conversation, 201);
    const conversationId = (await alice.json(conversation)).id;

    assert.deepEqual(await bob.json(await bob.get("/api/reports")), []);
    assert.deepEqual(await bob.json(await bob.get("/api/conversations")), []);

    assert.equal((await bob.get(`/api/reports/${reportId}`)).status, 404);
    assert.equal((await bob.get(`/api/conversations/${conversationId}/messages`)).status, 404);
    assert.equal(
      (await bob.post(`/api/conversations/${conversationId}/messages`, { content: "intrusion" })).status,
      404,
    );

    assert.equal((await alice.get(`/api/reports/${reportId}`)).status, 200);
    assert.equal((await alice.get(`/api/conversations/${conversationId}/messages`)).status, 200);
  });

  test("preferences are per user", async () => {
    const saved = await alice.put("/api/user-preferences", {
      theme: "dark",
      accentPalette: "rose",
      accentColor: "#123456",
    });
    await expectStatus(saved, 200);

    const bobPrefs = await bob.json(await bob.get("/api/user-preferences"));
    assert.equal(bobPrefs.theme, "system");
    assert.equal(bobPrefs.accentPalette, "teal");
    assert.equal(bobPrefs.accentColor, null);

    const alicePrefs = await alice.json(await alice.get("/api/user-preferences"));
    assert.equal(alicePrefs.theme, "dark");
    assert.equal(alicePrefs.accentPalette, "rose");
    assert.equal(alicePrefs.accentColor, "#123456");
  });
});

describe("response hardening", () => {
  test("baseline security headers are present and the framework fingerprint is hidden", async () => {
    const response = await fetch(`${server.baseUrl}/`);
    assert.equal(response.status, 200);
    const headers = response.headers;
    assert.equal(headers.get("x-powered-by"), null);
    assert.equal(headers.get("x-content-type-options"), "nosniff");
    assert.equal(headers.get("x-frame-options"), "DENY");
    assert.equal(headers.get("referrer-policy"), "strict-origin-when-cross-origin");
    assert.match(headers.get("permissions-policy") ?? "", /camera=\(\)/);
    assert.equal(headers.get("cross-origin-opener-policy"), "same-origin");
    assert.equal(headers.get("cross-origin-resource-policy"), "same-origin");
    // HSTS is production-only; the dev/test server must not pin HTTP.
    assert.equal(headers.get("strict-transport-security"), null);
    // No CSP has been deployed yet; the evaluation document tracks that gap.
    assert.equal(headers.get("content-security-policy"), null);
  });
});

describe("login rate limiting and proxy trust", () => {
  test("repeated failures are throttled and spoofed X-Forwarded-For does not reset the bucket", async () => {
    await resetLoginBuckets();

    for (let i = 0; i < 10; i += 1) {
      const response = await badLogin(server.baseUrl);
      assert.equal(response.status, 401, `attempt ${i + 1} should be an invalid credential`);
    }

    const blocked = await badLogin(server.baseUrl);
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get("retry-after")) > 0);

    // Development does not trust the proxy header, so a spoofed client address
    // cannot obtain a fresh 10-attempt budget.
    const spoofed = await badLogin(
      server.baseUrl,
      `203.0.113.${Math.floor(Math.random() * 200) + 1}`,
    );
    assert.equal(spoofed.status, 429);
  });
});

describe("shared PostgreSQL login rate limiting", () => {
  let second: TestServer;

  before(async () => {
    // A completely independent process against the same database. E2E_SKIP_DB_RESET
    // keeps the first instance's schema/data intact.
    second = await startTestServer(5059, { skipReset: true });
  });

  after(async () => {
    await second?.stop();
  });

  test("two independent instances share one counter and cannot double the budget", async () => {
    await resetLoginBuckets();
    const key = "login:ip:127.0.0.1";

    for (let i = 0; i < 5; i += 1) {
      assert.equal((await badLogin(server.baseUrl)).status, 401, `instance A attempt ${i + 1}`);
    }
    for (let i = 0; i < 5; i += 1) {
      assert.equal((await badLogin(second.baseUrl)).status, 401, `instance B attempt ${i + 1}`);
    }

    // The 11th attempt is blocked regardless of which instance handles it.
    assert.equal((await badLogin(second.baseUrl)).status, 429);
    assert.equal((await badLogin(server.baseUrl)).status, 429);

    const { rows } = await withDb((client) =>
      client.query("select hits from rate_limit_buckets where bucket_key = $1", [key]),
    );
    assert.equal(rows.length, 1, "both instances must write the same bucket row");
    assert.ok(Number(rows[0].hits) >= 12, `shared counter should include every attempt, got ${rows[0].hits}`);
  });

  test("concurrent logins cannot bypass the limit", async () => {
    await resetLoginBuckets();

    const responses = await Promise.all(Array.from({ length: 20 }, () => badLogin(server.baseUrl)));
    const statuses = responses.map((response) => response.status);
    const allowed = statuses.filter((status) => status === 401).length;
    const blocked = statuses.filter((status) => status === 429).length;

    assert.equal(allowed, 10, `exactly 10 concurrent attempts may pass, got ${allowed}`);
    assert.equal(blocked, 10, `the other 10 must be blocked, got ${blocked}`);
  });

  test("an expired window grants a fresh budget", async () => {
    await resetLoginBuckets();
    const key = "login:ip:127.0.0.1";
    const oldWindow = new Date(Date.now() - 30 * 60 * 1000);
    const expired = new Date(Date.now() - 15 * 60 * 1000);

    await withDb((client) =>
      client.query(
        "insert into rate_limit_buckets (bucket_key, window_start, hits, expires_at) values ($1, $2, 10, $3)",
        [key, oldWindow, expired],
      ),
    );

    assert.equal((await badLogin(server.baseUrl)).status, 401);
  });

  test("a successful login resets the shared budget", async () => {
    await resetLoginBuckets();
    const client = apiClient(server.baseUrl);
    const user = await register(client, "resetbudget");
    client.cookies.clear();

    for (let i = 0; i < 9; i += 1) {
      assert.equal((await badLogin(server.baseUrl)).status, 401);
    }

    const success = await client.post("/api/auth/login", { email: user.email, password });
    await expectStatus(success, 200);

    // The reset removed the shared row, so a fresh 10-attempt budget exists.
    for (let i = 0; i < 10; i += 1) {
      assert.equal((await badLogin(server.baseUrl)).status, 401, `post-reset attempt ${i + 1}`);
    }
    assert.equal((await badLogin(server.baseUrl)).status, 429);
  });
});

describe("rate-limit store outage", () => {
  let broken: TestServer;

  before(async () => {
    broken = await startTestServer(5071, {
      skipReset: true,
      skipDatabaseEnsure: true,
      env: {
        DATABASE_URL: `postgres://postgres@127.0.0.1:55432/talkeasy_missing_${Date.now()}`,
      },
    });
  });

  after(async () => {
    await broken?.stop();
  });

  test("auth fails closed with 503 instead of using an unbounded fallback", async () => {
    const response = await badLogin(broken.baseUrl);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("set-cookie"), null);

    // Give the child's stdout/stderr pipes a moment to flush.
    await new Promise((resolve) => setTimeout(resolve, 300));
    const logs = broken.getLogs();
    assert.match(logs, /rate-limit\] login store unavailable/);
    assert.match(logs, /failing closed/);
    // The throttle error log must not include the attempted password or email.
    assert.doesNotMatch(logs, /wrong-password/);
    assert.doesNotMatch(logs, /bruteforce-/);
  });
});

function startProductionServer(
  port: number,
  extraEnv: Record<string, string> = {},
): Promise<{ baseUrl: string; stop: () => Promise<void> }> {
  const entry = path.resolve(process.cwd(), "dist", "index.cjs");
  if (!existsSync(entry) || !existsSync(path.resolve(process.cwd(), "dist", "public", "index.html"))) {
    throw new Error("Production CSP check requires `npm run build` first");
  }
  const baseUrl = `http://127.0.0.1:${port}`;
  const child: ChildProcess = spawn(process.execPath, [entry], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: "production",
      HOST: "127.0.0.1",
      PORT: String(port),
      DATABASE_URL: integrationDatabaseUrl(),
      RATE_LIMIT_BACKEND: "postgres",
      JWT_SECRET: "integration-access-secret-not-for-production",
      JWT_REFRESH_SECRET: "integration-refresh-secret-not-for-production",
      APP_PUBLIC_URL: baseUrl,
      PUSH_PROVIDER: "none",
      ...extraEnv,
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  let logs = "";
  child.stdout?.on("data", (chunk: Buffer) => (logs += chunk.toString()));
  child.stderr?.on("data", (chunk: Buffer) => (logs += chunk.toString()));

  return (async () => {
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) throw new Error(`production server exited (${child.exitCode})\n${logs}`);
      try {
        const response = await fetch(`${baseUrl}/`, {
          headers: { Accept: "text/html" },
          signal: AbortSignal.timeout(2000),
        });
        if (response.ok) {
          return {
            baseUrl,
            stop: async () => {
              child.kill();
              await new Promise<void>((resolve) => {
                if (child.exitCode !== null) return resolve();
                child.once("exit", () => resolve());
                setTimeout(() => {
                  child.kill("SIGKILL");
                  resolve();
                }, 5000).unref?.();
              });
            },
          };
        }
      } catch {
        /* retry until the deadline */
      }
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    child.kill();
    throw new Error(`production server did not start\n${logs}`);
  })();
}

describe("rate-limit migration missing", () => {
  const dbName = "talkeasy_no_rate_limit";
  let noTable: TestServer;

  before(async () => {
    // A reachable database with no schema: this isolates "migration 012 was not
    // applied" from the missing-database case above.
    await recreateEmptyDatabase(dbName);
    noTable = await startTestServer(5076, {
      skipReset: true,
      skipDatabaseEnsure: true,
      env: { DATABASE_URL: databaseUrlWithName(dbName) },
    });
  });

  after(async () => {
    await noTable?.stop();
    await dropDatabase(dbName);
  });

  test("boot probe names the missing table and auth still fails closed", async () => {
    const response = await badLogin(noTable.baseUrl);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("set-cookie"), null);

    await new Promise((resolve) => setTimeout(resolve, 300));
    const logs = noTable.getLogs();
    assert.match(logs, /\[rate-limit\] store check failed \(42P01/);
    assert.match(logs, /auth requests will fail closed/);
    assert.match(logs, /\[rate-limit\] login store unavailable/);
    assert.doesNotMatch(logs, /wrong-password/);
    assert.doesNotMatch(logs, /bruteforce-/);
  });
});

describe("CSP report-only staging rollout", () => {
  let staging: TestServer;

  before(async () => {
    staging = await startTestServer(5072, {
      skipReset: true,
      env: { CSP_MODE: "report-only" },
    });
  });

  after(async () => {
    await staging?.stop();
  });

  test("report-only header is sent for HTML only and never enforcing", async () => {
    const page = await fetch(`${staging.baseUrl}/`, { headers: { Accept: "text/html" } });
    assert.equal(page.status, 200);
    assert.equal(page.headers.get("content-security-policy"), null, "must never enforce");
    const reportOnly = page.headers.get("content-security-policy-report-only");
    assert.ok(reportOnly, "report-only header should be present when explicitly configured");
    assert.match(reportOnly, /report-uri \/api\/csp-report/);
    assert.match(reportOnly, /script-src 'self'/);

    const api = await fetch(`${staging.baseUrl}/api/auth/user`, { headers: { Accept: "text/html" } });
    assert.equal(api.status, 401);
    assert.equal(api.headers.get("content-security-policy-report-only"), null);

    // Non-navigation resources must stay header-free too.
    for (const asset of ["/sw.js", "/manifest.webmanifest", "/favicon.svg"]) {
      const response = await fetch(`${staging.baseUrl}${asset}`);
      assert.equal(response.status, 200, `${asset} should be served`);
      assert.equal(
        response.headers.get("content-security-policy-report-only"),
        null,
        `${asset} must not receive the document CSP header`,
      );
    }
  });

  test("default server emits no CSP header at all", async () => {
    const response = await fetch(`${server.baseUrl}/`, { headers: { Accept: "text/html" } });
    assert.equal(response.headers.get("content-security-policy"), null);
    assert.equal(response.headers.get("content-security-policy-report-only"), null);
  });

  test("production server never enforces a CSP", async () => {
    const production = await startProductionServer(5073);
    try {
      const response = await fetch(`${production.baseUrl}/`, { headers: { Accept: "text/html" } });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("content-security-policy"), null);
      assert.equal(response.headers.get("content-security-policy-report-only"), null);
    } finally {
      await production.stop();
    }
  });

  test("a production-mode staging build emits only the strict report-only policy", async () => {
    // This is the closest local approximation of hosted staging: the built
    // server, NODE_ENV=production (strict policy, static assets) plus the
    // staging CSP_MODE. Nothing here proves a hosted deployment.
    const hostedStyle = await startProductionServer(5075, { CSP_MODE: "report-only" });
    try {
      const page = await fetch(`${hostedStyle.baseUrl}/`, { headers: { Accept: "text/html" } });
      assert.equal(page.status, 200);
      assert.equal(page.headers.get("content-security-policy"), null, "must never enforce");

      const reportOnly = page.headers.get("content-security-policy-report-only");
      assert.ok(reportOnly, "report-only header should be present");
      assert.match(reportOnly, /report-uri \/api\/csp-report/);

      const scriptSrc = reportOnly
        .split("; ")
        .find((directive) => directive.startsWith("script-src"));
      assert.ok(scriptSrc);
      assert.match(scriptSrc!, /'self'/);
      assert.match(scriptSrc!, /'sha256-/);
      assert.doesNotMatch(scriptSrc!, /unsafe-inline|unsafe-eval/);

      const api = await fetch(`${hostedStyle.baseUrl}/api/auth/user`, {
        headers: { Accept: "text/html" },
      });
      assert.equal(api.status, 401);
      assert.equal(api.headers.get("content-security-policy-report-only"), null);

      const worker = await fetch(`${hostedStyle.baseUrl}/sw.js`);
      assert.equal(worker.status, 200);
      assert.equal(worker.headers.get("content-security-policy-report-only"), null);
    } finally {
      await hostedStyle.stop();
    }
  });

  test("valid legacy and Reporting API payloads are accepted", async () => {
    const legacy = await fetch(`${staging.baseUrl}/api/csp-report`, {
      method: "POST",
      headers: { "Content-Type": "application/csp-report" },
      body: JSON.stringify({
        "csp-report": {
          "document-uri": "https://app.example.test/dashboard?token=SUPERSECRET",
          "violated-directive": "script-src-elem",
          "effective-directive": "script-src-elem",
          disposition: "report",
          "script-sample": "COOKIE=session-secret",
        },
      }),
    });
    assert.equal(legacy.status, 204);

    const modern = await fetch(`${staging.baseUrl}/api/csp-report`, {
      method: "POST",
      headers: { "Content-Type": "application/reports+json" },
      body: JSON.stringify([
        {
          type: "csp-violation",
          body: {
            documentURL: "https://app.example.test/?token=SUPERSECRET",
            effectiveDirective: "img-src",
            disposition: "report",
          },
        },
      ]),
    });
    assert.equal(modern.status, 204);

    await new Promise((resolve) => setTimeout(resolve, 300));
    const logs = staging.getLogs();
    assert.match(logs, /\[csp-report\] disposition=report directive=script-src-elem/);
    assert.match(logs, /\[csp-report\] disposition=report directive=img-src/);
    // Metadata-only logging: no URLs, query strings, samples or cookies.
    assert.doesNotMatch(logs, /SUPERSECRET/);
    assert.doesNotMatch(logs, /session-secret/);
    assert.doesNotMatch(logs, /document-uri/);
  });

  test("malformed, empty, oversized and unknown payloads are rejected", async () => {
    const malformed = await fetch(`${staging.baseUrl}/api/csp-report`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"csp-report": {"document-uri": "https://x/?token=SUPERSECRET"',
    });
    assert.equal(malformed.status, 400);
    assert.doesNotMatch(await malformed.text(), /SUPERSECRET/);

    const empty = await fetch(`${staging.baseUrl}/api/csp-report`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(empty.status, 400);

    const oversized = await fetch(`${staging.baseUrl}/api/csp-report`, {
      method: "POST",
      headers: { "Content-Type": "application/csp-report" },
      body: JSON.stringify({ "csp-report": { "effective-directive": "script-src", pad: "a".repeat(9000) } }),
    });
    assert.equal(oversized.status, 413);
  });

  test("report intake is rate limited per client", async () => {
    await withDb((client) =>
      client.query("delete from rate_limit_buckets where bucket_key like 'csp-report:ip:%'"),
    );

    let sawLimit = false;
    for (let i = 0; i < 70; i += 1) {
      const response = await fetch(`${staging.baseUrl}/api/csp-report`, {
        method: "POST",
        headers: { "Content-Type": "application/csp-report" },
        body: JSON.stringify({ "csp-report": { "effective-directive": "script-src" } }),
      });
      if (response.status === 429) {
        assert.ok(Number(response.headers.get("retry-after")) > 0);
        sawLimit = true;
        break;
      }
      assert.equal(response.status, 204);
    }
    assert.ok(sawLimit, "report intake must stop accepting after the per-IP budget");
  });
});
