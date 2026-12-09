import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT || 5057);
const BASE_URL = `http://127.0.0.1:${PORT}`;

/**
 * Browser E2E configuration.
 *
 * The web server is a dedicated bootstrap script that recreates a private
 * PostgreSQL schema on the local test cluster before starting Express + Vite.
 * DATABASE_URL must therefore be an isolated database such as
 * `postgres://postgres@127.0.0.1:55432/talkeasy_e2e` — never talkeasy_dev or a
 * hosted database. See e2e/server.ts for the loopback/reset guards.
 */
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  outputDir: "test-results",
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    colorScheme: "light",
  },
  projects: [
    {
      name: "chromium-desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } },
      grepInvert: /@mobile/,
    },
    {
      name: "chromium-mobile",
      use: { ...devices["Pixel 7"] },
      // Only the responsive drawer suite runs at the mobile viewport; every
      // desktop test would otherwise be repeated pointlessly.
      grep: /@mobile/,
    },
  ],
  webServer: {
    command: "node --import tsx e2e/server.ts",
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: "pipe",
    stderr: "pipe",
    env: {
      NODE_ENV: "development",
      HOST: "127.0.0.1",
      PORT: String(PORT),
      DATABASE_URL:
        process.env.E2E_DATABASE_URL ||
        "postgres://postgres@127.0.0.1:55432/talkeasy_e2e",
      E2E_ALLOW_DB_RESET: "1",
      JWT_SECRET: "e2e-access-secret-not-for-production",
      JWT_REFRESH_SECRET: "e2e-refresh-secret-not-for-production",
      APP_PUBLIC_URL: BASE_URL,
      PUSH_PROVIDER: "none",
      // Run every browser test under the non-enforcing report-only policy, so
      // real pages, fonts, workers and downloads are exercised by it.
      CSP_MODE: process.env.E2E_CSP_MODE || "report-only",
    },
  },
});
