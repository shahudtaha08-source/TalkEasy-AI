import { test, expect, type Page } from "@playwright/test";
import { openDashboard, registerAccount, seedDashboardData } from "./fixtures";

function widget(page: Page, id: string) {
  return page.getByTestId(`dashboard-widget-${id}`);
}

async function delayDashboardApis(page: Page, delayMs: number): Promise<void> {
  const pattern = /\/(api\/(moods|sleep-entries|water-entries))(\?|$)/;
  await page.route(pattern, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    await route.continue();
  });
}

async function failDashboardApis(page: Page): Promise<void> {
  const pattern = /\/(api\/(moods|sleep-entries|water-entries))(\?|$)/;
  await page.route(pattern, (route) => route.abort("failed"));
}

test.describe("dashboard widgets with real data", () => {
  test("empty account shows empty states, never fabricated metrics", async ({ page }) => {
    await registerAccount(page);
    await openDashboard(page);

    await expect(widget(page, "sleep-summary")).toContainText("No data recorded yet");
    await expect(widget(page, "water-summary")).toContainText("0.0L");
    await expect(widget(page, "mood-trend-30")).toContainText("No data recorded yet");
    await expect(widget(page, "today-mood")).toContainText("No mood logged yet today.");
    await expect(page.getByText("Demo Mode")).toHaveCount(0);
  });

  test("records written through the API are rendered by the widgets", async ({ page }) => {
    await registerAccount(page);
    await seedDashboardData(page.request);
    await openDashboard(page);

    await expect(widget(page, "today-mood")).toContainText("happy");
    await expect(widget(page, "sleep-summary")).toContainText("7.5h");
    await expect(widget(page, "water-summary")).toContainText("0.8L");
    await expect(widget(page, "mood-trend-30")).toContainText("1");
    await expect(widget(page, "mood-trend-30")).toContainText("happy · 1×");

    // The UI values match the authenticated API responses.
    const moods = await (await page.request.get("/api/moods")).json();
    const water = await (await page.request.get("/api/water-entries")).json();
    const sleep = await (await page.request.get("/api/sleep-entries")).json();
    expect(moods).toHaveLength(1);
    expect(moods[0].mood).toBe("happy");
    expect(water[0].amountMl).toBe(750);
    expect(sleep[0].totalSleep).toBe(7.5);
  });

  test("slow APIs show a loading state instead of an empty or invented value", async ({ page }) => {
    await registerAccount(page);
    await delayDashboardApis(page, 3000);

    await page.goto("/dashboard");
    await expect(widget(page, "sleep-summary")).toContainText("Loading...");
    await expect(widget(page, "water-summary")).toContainText("Loading...");
    await expect(widget(page, "mood-trend-30")).toContainText("Loading...");
    await expect(widget(page, "sleep-summary")).not.toContainText("No data recorded yet");

    await expect(widget(page, "sleep-summary")).toContainText("No data recorded yet", {
      timeout: 15_000,
    });
    await expect(widget(page, "water-summary")).toContainText("0.0L", { timeout: 15_000 });
  });

  test("failed APIs show an error state, not fake data", async ({ page }) => {
    await registerAccount(page);
    await failDashboardApis(page);

    await page.goto("/dashboard");
    await expect(widget(page, "sleep-summary")).toContainText("Couldn't load this data");
    await expect(widget(page, "water-summary")).toContainText("Couldn't load this data");
    await expect(widget(page, "mood-trend-30")).toContainText("Couldn't load this data");
    await expect(widget(page, "sleep-summary")).not.toContainText("7.5");
    await expect(widget(page, "water-summary")).not.toContainText("0.8L");
  });

  test("demo mode is labelled and does not present simulated data as real", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("talkeasy_demo_mode", "true");
      localStorage.setItem("talkeasy_demo_started_at", String(Date.now()));
    });

    await page.goto("/dashboard");
    await expect(page.getByText("Demo Mode").first()).toBeVisible();
    // The sidebar footer renders the demo user's first name; there is no
    // single "Demo User" text node because first/last name are separate.
    await expect(page.locator("#app-sidebar").getByText("Demo", { exact: true }).first()).toBeVisible();
    await expect(widget(page, "sleep-summary")).toContainText("No data recorded yet");
    await expect(widget(page, "water-summary")).toContainText("0.0L");

    // Demo data lives in localStorage only; nothing was sent to the real API.
    const demoMoods = await page.evaluate(() =>
      localStorage.getItem("talkeasy_demo_moods"),
    );
    expect(demoMoods ?? "[]").toBe("[]");
  });
});
