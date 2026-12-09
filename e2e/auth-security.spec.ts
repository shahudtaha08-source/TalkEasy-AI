import { test, expect } from "@playwright/test";
import { openDashboard, registerAccount } from "./fixtures";

test.describe("auth refresh and response hardening", () => {
  test("an expired access cookie is refreshed transparently", async ({ page, baseURL }) => {
    await registerAccount(page);
    await page.goto("/dashboard");
    await expect(page.locator("#app-sidebar")).toBeVisible();

    const before = await page.context().cookies();
    const refreshBefore = before.find((cookie) => cookie.name === "talkeasy_refresh");
    const accessBefore = before.find((cookie) => cookie.name === "talkeasy_access");
    expect(refreshBefore?.value).toBeTruthy();
    expect(accessBefore?.value).toBeTruthy();

    const host = new URL(baseURL!).hostname;
    await page.context().clearCookies({ name: "talkeasy_access" });
    await page.context().addCookies([
      {
        name: "talkeasy_access",
        value: "expired.invalid.jwt",
        domain: host,
        path: "/",
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);

    // The app's fetchWithAuth sees 401, calls /api/auth/refresh once, retries.
    await openDashboard(page);
    await expect(page.getByRole("button", { name: "Logout" })).toBeVisible();
    await expect(page.getByText("Sign in to your account")).toHaveCount(0);

    const after = await page.context().cookies();
    const accessAfter = after.find((cookie) => cookie.name === "talkeasy_access");
    const refreshAfter = after.find((cookie) => cookie.name === "talkeasy_refresh");
    expect(accessAfter?.value).toBeTruthy();
    expect(accessAfter?.value).not.toBe("expired.invalid.jwt");
    expect(refreshAfter?.value).toBeTruthy();

    const user = await page.request.get("/api/auth/user");
    expect(user.ok()).toBeTruthy();

    // Rapid navigation after the refresh keeps the session alive. Scope to the
    // sidebar because the dashboard quick actions reuse similar link names.
    const nav = page.locator("#app-sidebar");
    await nav.getByRole("link", { name: "Personal Journal", exact: true }).click();
    await nav.getByRole("link", { name: "Sleep Tracker", exact: true }).click();
    await nav.getByRole("link", { name: "Dashboard", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    expect((await page.request.get("/api/auth/user")).ok()).toBeTruthy();
  });

  test("security headers are applied and the server fingerprint is hidden", async ({ request }) => {
    const response = await request.get("/");
    expect(response.ok()).toBeTruthy();
    const headers = response.headers();
    expect(headers["x-powered-by"]).toBeUndefined();
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["permissions-policy"]).toContain("camera=()");
    expect(headers["cross-origin-opener-policy"]).toBe("same-origin");
    expect(headers["cross-origin-resource-policy"]).toBe("same-origin");
    // HSTS is production-only; this dev server must not send it.
    expect(headers["strict-transport-security"]).toBeUndefined();
  });

  test("protected APIs reject anonymous requests", async ({ request }) => {
    for (const path of ["/api/auth/user", "/api/moods", "/api/user-preferences", "/api/water-entries"]) {
      const response = await request.get(path);
      expect(response.status(), path).toBe(401);
    }
  });
});
