import { expect, type Page, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";

export interface TestAccount {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}

export function newAccount(prefix = "e2e"): TestAccount {
  const id = randomUUID().slice(0, 8);
  return {
    email: `${prefix}-${id}@example.test`,
    password: "E2e-password-123",
    firstName: "E2E",
    lastName: id,
  };
}

/** Registers a unique account and leaves the authenticated cookies in the page context. */
export async function registerAccount(page: Page, account = newAccount()): Promise<TestAccount> {
  const response = await page.request.post("/api/auth/register", {
    data: {
      email: account.email,
      password: account.password,
      firstName: account.firstName,
      lastName: account.lastName,
      ageGroup: "Young Adult (20-35)",
      preferredLanguage: "English",
    },
  });
  expect(response.status(), `register failed: ${await response.text()}`).toBe(201);
  return account;
}

export async function logout(page: Page): Promise<void> {
  const response = await page.request.post("/api/auth/logout");
  expect(response.ok()).toBeTruthy();
}

export async function openDashboard(page: Page): Promise<void> {
  await page.goto("/dashboard");
  // Desktop shows the fixed rail; below the lg breakpoint the same element is an
  // off-canvas drawer and only the mobile top-bar menu button is visible.
  const openMenu = page.getByRole("button", { name: "Open menu" });
  if (await openMenu.isVisible()) {
    await expect(openMenu).toBeVisible();
  } else {
    await expect(page.locator("#app-sidebar")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Primary navigation" }).first()).toBeVisible();
  }
  await expect(page.locator("main h1").first()).toBeVisible();
}

function today(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/** Writes real records through the public API for the currently authenticated account. */
export async function seedDashboardData(request: APIRequestContext): Promise<void> {
  const date = today();
  const mood = await request.post("/api/moods", {
    data: { mood: "happy", notes: "E2E seeded mood", date },
  });
  expect(mood.status(), await mood.text()).toBe(201);

  const water = await request.post("/api/water-entries", {
    data: { amountMl: 750, date },
  });
  expect(water.status(), await water.text()).toBe(201);

  const sleep = await request.post("/api/sleep-entries", {
    data: { nightSleep: 7, nap: 0.5, totalSleep: 7.5, date },
  });
  expect([200, 201]).toContain(sleep.status());
}

export async function getPreferences(page: Page): Promise<Record<string, unknown>> {
  const response = await page.request.get("/api/user-preferences");
  expect(response.ok()).toBeTruthy();
  return response.json();
}

export async function expectTheme(page: Page, theme: "light" | "dark"): Promise<void> {
  await expect
    .poll(() => page.locator("html").getAttribute("data-theme"), { timeout: 10_000 })
    .toBe(theme);
}
