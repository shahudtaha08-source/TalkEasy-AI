/**
 * E2E server bootstrap.
 *
 * Playwright starts this process instead of the normal dev server so the suite
 * can run against a throw-away PostgreSQL schema. The database named by
 * DATABASE_URL must be a dedicated test database (on the private local cluster,
 * not `talkeasy_dev`). We never touch a remote/production URL: the reset is
 * refused unless E2E_ALLOW_DB_RESET=1 and the host is a loopback address.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";

const { Client } = pg;

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  throw new Error("E2E: DATABASE_URL must point at the isolated test database");
}

const url = new URL(DATABASE_URL);
const isLoopback = ["127.0.0.1", "localhost", "::1"].includes(url.hostname);
if (!isLoopback) {
  throw new Error(`E2E: refusing to reset non-loopback database host ${url.hostname}`);
}
const skipReset = process.env.E2E_SKIP_DB_RESET === "1";
if (!skipReset && process.env.E2E_ALLOW_DB_RESET !== "1") {
  throw new Error("E2E: refusing to reset the database without E2E_ALLOW_DB_RESET=1");
}

/**
 * 003 seeds `reflection_prompts`, which is created by 004. The numbered prefix
 * order therefore is not the execution order for these two legacy files.
 */
const PREFERRED_ORDER = [
  "0000_nostalgic_tempest.sql",
  "002_v6_new_tables.sql",
  "004_v6_1_wellness_tables.sql",
  "003_seed_reflection_prompts.sql",
];

function migrationFiles(): string[] {
  const dir = path.resolve(process.cwd(), "migrations");
  const all = readdirSync(dir).filter((name) => name.endsWith(".sql")).sort();
  const ordered = PREFERRED_ORDER.filter((name) => all.includes(name));
  for (const name of all) {
    if (!ordered.includes(name)) ordered.push(name);
  }
  return ordered.map((name) => path.join(dir, name));
}

async function resetAndMigrate(): Promise<void> {
  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    await client.query("DROP SCHEMA IF EXISTS public CASCADE");
    await client.query("CREATE SCHEMA public");
    for (const file of migrationFiles()) {
      const sql = readFileSync(file, "utf-8");
      try {
        await client.query(sql);
        console.log(`[e2e] applied ${path.basename(file)}`);
      } catch (error) {
        console.error(`[e2e] migration failed: ${path.basename(file)}`);
        throw error;
      }
    }
  } finally {
    await client.end();
  }
}

await (skipReset ? Promise.resolve() : resetAndMigrate());

// `server/index.ts` reads these at module load and starts Express/Vite.
process.env.NODE_ENV ||= "development";
process.env.PUSH_PROVIDER ||= "none";
await import("../server/index.ts");
