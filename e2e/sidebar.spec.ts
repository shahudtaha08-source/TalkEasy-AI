import { test, expect, type Page } from "@playwright/test";
import { openDashboard, registerAccount } from "./fixtures";

function sidebar(page: Page) {
  return page.locator("#app-sidebar");
}

async function clickNav(page: Page, name: string): Promise<void> {
  await sidebar(page).getByRole("link", { name, exact: true }).click();
}

test.describe("sidebar navigation", () => {
  test.beforeEach(async ({ page }) => {
    await registerAccount(page);
    await openDashboard(page);
  });

  test("every top-level destination loads its lazy route", async ({ page }) => {
    const destinations: Array<[string, RegExp, string]> = [
      ["Personal Journal", /\/journal$/, "Journal"],
      ["Wellness Insights", /\/insights\/wellness$/, "Insights"],
      ["Sleep Tracker", /\/sleep$/, "Sleep"],
      ["Water Intake", /\/water$/, "Water"],
    ];

    for (const [linkName, url, heading] of destinations) {
      await clickNav(page, linkName);
      await expect(page).toHaveURL(url);
      await expect(page.locator("main h1").first()).toBeVisible();
      await expect(page.locator("main")).toContainText(new RegExp(heading, "i"));
    }
  });

  test("categories collapse and re-expand without changing route", async ({ page }) => {
    const trackers = sidebar(page).getByRole("button", { name: "Trackers" });
    await expect(trackers).toHaveAttribute("aria-expanded", "true");
    await expect(sidebar(page).getByRole("link", { name: "Sleep Tracker" })).toBeVisible();

    await trackers.click();
    await expect(trackers).toHaveAttribute("aria-expanded", "false");
    await expect(sidebar(page).getByRole("link", { name: "Sleep Tracker" })).toBeHidden();
    await expect(page).toHaveURL(/\/dashboard$/);

    await trackers.click();
    await expect(trackers).toHaveAttribute("aria-expanded", "true");
    await expect(sidebar(page).getByRole("link", { name: "Sleep Tracker" })).toBeVisible();
  });

  test("keyboard activates links and category toggles", async ({ page }) => {
    const journal = sidebar(page).getByRole("link", { name: "Personal Journal", exact: true });
    await journal.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/journal$/);

    const trackers = sidebar(page).getByRole("button", { name: "Trackers" });
    await trackers.focus();
    await page.keyboard.press("Space");
    await expect(trackers).toHaveAttribute("aria-expanded", "false");
  });

  test("desktop rail collapses to icons and persists the preference", async ({ page }) => {
    await expect(sidebar(page)).toHaveClass(/lg:w-64/);
    await sidebar(page).getByRole("button", { name: "Collapse sidebar" }).click();
    await expect(sidebar(page)).toHaveClass(/lg:w-20/);
    await expect(sidebar(page).getByRole("button", { name: "Expand sidebar" })).toBeVisible();

    const dashboardLabel = sidebar(page)
      .locator('a[href="/dashboard"]')
      .locator("span")
      .first();
    await expect(dashboardLabel).toBeHidden();
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("talkeasy:sidebar-collapsed")))
      .toBe("1");

    await page.reload();
    await expect(sidebar(page)).toHaveClass(/lg:w-20/);
    await sidebar(page).getByRole("button", { name: "Expand sidebar" }).click();
    await expect(sidebar(page)).toHaveClass(/lg:w-64/);
  });

  test("shows the route loading fallback while a page chunk downloads", async ({ page }) => {
    await page.route(/\/src\/pages\/Journal\.tsx/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });

    await clickNav(page, "Personal Journal");
    await expect(page.getByRole("status").filter({ hasText: "Loading" }).first()).toBeVisible();
    await expect(page).toHaveURL(/\/journal$/);
    await expect(page.locator("main h1").first()).toBeVisible({ timeout: 20_000 });
  });

  test("rapid navigation settles on the last requested route", async ({ page }) => {
    await clickNav(page, "Personal Journal");
    await clickNav(page, "Water Intake");
    await clickNav(page, "Sleep Tracker");
    await expect(page).toHaveURL(/\/sleep$/);
    await expect(page.locator("main h1").first()).toBeVisible();
  });
});

test.describe("sidebar mobile drawer @mobile", () => {
  test("drawer opens, traps focus, closes on navigation and Escape", async ({ page }) => {
    await registerAccount(page);
    await openDashboard(page);

    const mobileSidebar = sidebar(page);
    await expect(mobileSidebar).toHaveAttribute("aria-hidden", "true");
    const openButton = page.getByRole("button", { name: "Open menu" });
    await openButton.click();
    await expect(mobileSidebar).toHaveAttribute("role", "dialog");
    await expect(mobileSidebar).toBeVisible();
    await expect(page.getByRole("button", { name: "Close menu" })).toBeFocused();

    // Focus stays inside the modal drawer while tabbing.
    for (let i = 0; i < 12; i += 1) await page.keyboard.press("Tab");
    const focusInside = await page.evaluate(() => {
      const aside = document.querySelector("#app-sidebar");
      return Boolean(aside && aside.contains(document.activeElement));
    });
    expect(focusInside).toBe(true);

    await mobileSidebar.getByRole("link", { name: "Personal Journal", exact: true }).click();
    await expect(page).toHaveURL(/\/journal$/);
    await expect(mobileSidebar).toHaveAttribute("aria-hidden", "true");

    await openButton.click();
    await expect(mobileSidebar).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(mobileSidebar).toHaveAttribute("aria-hidden", "true");
    await expect(openButton).toBeFocused();
  });
});