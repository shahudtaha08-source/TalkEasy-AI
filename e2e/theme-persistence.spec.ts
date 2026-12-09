import { test, expect } from "@playwright/test";
import {
  expectTheme,
  getPreferences,
  logout,
  newAccount,
  registerAccount,
} from "./fixtures";

test.describe("theme and accent persistence", () => {
  test("theme, palette and custom accent survive reload and rapid navigation", async ({ page }) => {
    await registerAccount(page);
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Appearance" })).toBeVisible();

    await page.getByRole("button", { name: "Dark", exact: true }).click();
    await expectTheme(page, "dark");
    await expect.poll(async () => (await getPreferences(page)).theme).toBe("dark");

    await page.getByRole("button", { name: "Rose", exact: true }).click();
    await expect
      .poll(() => page.locator("html").getAttribute("data-palette"))
      .toBe("rose");
    await expect.poll(async () => (await getPreferences(page)).accentPalette).toBe("rose");

    const accentInput = page.getByRole("textbox", { name: "Accent colour hex value" });
    await accentInput.fill("#123456");
    await accentInput.press("Enter");
    await expect
      .poll(async () => (await getPreferences(page)).accentColor, { timeout: 10_000 })
      .toBe("#123456");
    const appliedAccent = await page.evaluate(() =>
      document.documentElement.style.getPropertyValue("--primary").trim(),
    );
    expect(appliedAccent).not.toBe("");

    await page.reload();
    await expectTheme(page, "dark");
    await expect(page.locator("html")).toHaveAttribute("data-palette", "rose");
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.style.getPropertyValue("--primary").trim()),
      )
      .toBe(appliedAccent);

    // Rapid cross-route navigation must not reset or leak the theme.
    await page.goto("/dashboard");
    await page.goto("/journal");
    await page.goto("/sleep");
    await expectTheme(page, "dark");
    await expect(page.locator("html")).toHaveAttribute("data-palette", "rose");
  });

  test("a second account does not inherit the first account's theme", async ({ page }) => {
    const first = await registerAccount(page);
    await page.goto("/settings");
    await page.getByRole("button", { name: "Dark", exact: true }).click();
    await page.getByRole("button", { name: "Rose", exact: true }).click();
    await expectTheme(page, "dark");

    await logout(page);
    const second = { ...newAccount("second"), firstName: "Second" };
    await registerAccount(page, second);
    await page.goto("/settings");

    // The new account's server defaults win over the previous account's device
    // cache; the previous account's stored row stays unchanged.
    const secondPrefs = await getPreferences(page);
    expect(secondPrefs.theme).toBe("system");
    expect(secondPrefs.accentPalette).toBe("teal");
    expect(secondPrefs.accentColor ?? null).toBeNull();

    await expectTheme(page, "light");
    await expect(page.locator("html")).toHaveAttribute("data-palette", "teal");

    // Switching back by signing in again restores the first account's choices
    // through the refresh/login endpoint, not the second account's state.
    await logout(page);
    const login = await page.request.post("/api/auth/login", {
      data: { email: first.email, password: first.password },
    });
    expect(login.ok(), await login.text()).toBeTruthy();
    await page.goto("/settings");
    await expectTheme(page, "dark");
    await expect(page.locator("html")).toHaveAttribute("data-palette", "rose");
  });
});
