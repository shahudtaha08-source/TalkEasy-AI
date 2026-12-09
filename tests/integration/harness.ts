/**
 * Integration-test harness.
 *
 * Starts the real Express app (via the same E2E bootstrap used by Playwright)
 * against its own throw-away database on the private local PostgreSQL cluster.
 * The database is created if missing and then reset by e2e/server.ts.
 *
 * Guards mirror e2e/server.ts: loopback host only, and E2E_ALLOW_DB_RESET=1 is
 * required before any schema is dropped. A hosted/production DATABASE_URL is
 * rejected rather than silently wiped.
 */
import { spawn, type ChildProcess } from "node:child_process";
import pg from "pg";

const { Client } = pg;

export interface TestServer {
  baseUrl: string;
  stop: () => Promise<void>;
  getLogs: () => string;
}

export interface StartTestServerOptions {
  /** Second instance against the same database: never reset the schema. */
  skipReset?: boolean;
  /** Skip creating the database (used to simulate a database outage). */
  skipDatabaseEnsure?: boolean;
  /** Extra environment variables for this instance. */
  env?: Record<string, string>;
}

function databaseUrl(): string {
  return (
    process.env.INTEGRATION_DATABASE_URL ||
    "postgres://postgres@127.0.0.1:55432/talkeasy_integration"
  );
}

/** Connection string for direct assertions against the isolated test database. */
export function integrationDatabaseUrl(): string {
  return databaseUrl();
}

async function ensureDatabase(url: URL): Promise<void> {
  const adminUrl = new URL(url.toString());
  adminUrl.pathname = "/postgres";
  const client = new Client({ connectionString: adminUrl.toString() });
  await client.connect();
  try {
    const name = decodeURIComponent(url.pathname.replace(/^\//, ""));
    const existing = await client.query("select 1 from pg_database where datname = $1", [name]);
    if (existing.rowCount === 0) {
      if (!/^[a-zA-Z0-9_]+$/.test(name)) throw new Error(`Unsafe database name: ${name}`);
      await client.query(`create database "${name}"`);
      console.log(`[integration] created database ${name}`);
    }
  } finally {
    await client.end();
  }
}

export async function startTestServer(
  port = 5058,
  options: StartTestServerOptions = {},
): Promise<TestServer> {
  const raw = databaseUrl();
  const url = new URL(raw);
  if (!["127.0.0.1", "localhost", "::1"].includes(url.hostname)) {
    throw new Error(`Integration tests refuse non-loopback database host: ${url.hostname}`);
  }

  if (!options.skipDatabaseEnsure) await ensureDatabase(url);

  const baseUrl = `http://127.0.0.1:${port}`;
  const child: ChildProcess = spawn(
    process.execPath,
    ["--import", "tsx", "e2e/server.ts"],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: "development",
        HOST: "127.0.0.1",
        PORT: String(port),
        DATABASE_URL: raw,
        E2E_ALLOW_DB_RESET: "1",
        E2E_SKIP_DB_RESET: options.skipReset ? "1" : "0",
        RATE_LIMIT_BACKEND: "postgres",
        JWT_SECRET: "integration-access-secret-not-for-production",
        JWT_REFRESH_SECRET: "integration-refresh-secret-not-for-production",
        APP_PUBLIC_URL: baseUrl,
        PUSH_PROVIDER: "none",
        ...options.env,
      },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    },
  );

  const logs: string[] = [];
  const capture = (chunk: Buffer, stream: "out" | "err") => {
    const text = chunk.toString();
    logs.push(text);
    if (logs.length > 200) logs.shift();
    if (process.env.INTEGRATION_VERBOSE === "1") process[stream === "err" ? "stderr" : "stdout"].write(text);
  };
  child.stdout?.on("data", (chunk: Buffer) => capture(chunk, "out"));
  child.stderr?.on("data", (chunk: Buffer) => capture(chunk, "err"));

  const deadline = Date.now() + 90_000;
  let lastError: unknown;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(
        `Integration server exited early (${child.exitCode}).\n${logs.join("")}`,
      );
    }
    try {
      const response = await fetch(`${baseUrl}/`, { signal: AbortSignal.timeout(2000) });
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
          getLogs: () => logs.join(""),
        };
      }
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }

  child.kill();
  throw new Error(
    `Integration server did not become ready: ${String(lastError)}\n${logs.join("")}`,
  );
}

export interface ApiClient {
  get: (path: string, headers?: Record<string, string>) => Promise<Response>;
  post: (path: string, body: unknown, headers?: Record<string, string>) => Promise<Response>;
  put: (path: string, body: unknown, headers?: Record<string, string>) => Promise<Response>;
  patch: (path: string, body: unknown, headers?: Record<string, string>) => Promise<Response>;
  delete: (path: string, headers?: Record<string, string>) => Promise<Response>;
  cookies: Map<string, string>;
  setCookie: (name: string, value: string) => void;
  json: <T = any>(response: Response) => Promise<T>;
}

/**
 * Minimal cookie-aware fetch client. Node's fetch does not keep cookies, and
 * the auth flow intentionally relies on httpOnly access/refresh cookies.
 */
export function apiClient(baseUrl: string): ApiClient {
  const cookies = new Map<string, string>();

  const store = (response: Response) => {
    const setCookies = response.headers.getSetCookie?.() ?? [];
    for (const header of setCookies) {
      const pair = header.split(";")[0];
      const index = pair.indexOf("=");
      if (index <= 0) continue;
      const name = pair.slice(0, index).trim();
      const value = pair.slice(index + 1).trim();
      if (!value || /expires=thu, 01 jan 1970/i.test(header)) cookies.delete(name);
      else cookies.set(name, value);
    }
  };

  const call = async (
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) => {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(cookies.size
          ? { Cookie: [...cookies.entries()].map(([name, value]) => `${name}=${value}`).join("; ") }
          : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "manual",
    });
    store(response);
    return response;
  };

  return {
    get: (path, headers) => call("GET", path, undefined, headers),
    post: (path, body, headers) => call("POST", path, body, headers),
    put: (path, body, headers) => call("PUT", path, body, headers),
    patch: (path, body, headers) => call("PATCH", path, body, headers),
    delete: (path, headers) => call("DELETE", path, undefined, headers),
    cookies,
    setCookie: (name, value) => cookies.set(name, value),
    json: async <T,>(response: Response) => (await response.json()) as T,
  };
}
