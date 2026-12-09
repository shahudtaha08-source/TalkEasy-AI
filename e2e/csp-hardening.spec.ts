import { test, expect, type ConsoleMessage } from "@playwright/test";

/**
 * Real-browser validation of the staged CSP report-only rollout.
 *
 * The Playwright web server runs with `CSP_MODE=report-only`, so every test in
 * the suite already exercises the policy. These tests additionally prove:
 *   • the header is the report-only one (never enforcing);
 *   • the inline theme bootstrap, Google Fonts, service worker and blob
 *     downloads work under it;
 *   • the browser actually submits a violation report to /api/csp-report.
 */
test.describe("CSP report-only in a real browser", () => {
  test("document receives report-only header, never an enforcing one", async ({ page }) => {
    const response = await page.goto("/");
    expect(response).not.toBeNull();
    const headers = response!.headers();
    expect(headers["content-security-policy"]).toBeUndefined();
    expect(headers["content-security-policy-report-only"]).toContain("report-uri /api/csp-report");
  });

  test("inline theme bootstrap, Google Fonts and blob download still work", async ({ page }) => {
    const violations: string[] = [];
    page.on("console", (message: ConsoleMessage) => {
      if (message.type() === "error" && /content security policy/i.test(message.text())) {
        violations.push(message.text());
      }
    });

    await page.goto("/");
    // The pre-paint theme script executed: the attribute is set without React.
    await expect
      .poll(() => page.evaluate(() => document.documentElement.getAttribute("data-theme")))
      .toMatch(/^(light|dark)$/);

    // Google Fonts stylesheet is present and the font stack resolves.
    await expect(page.locator('link[href*="fonts.googleapis.com"]').first()).toBeAttached();

    // Blob URL download (ReportLibrary uses this mechanism).
    const downloadPromise = page.waitForEvent("download");
    await page.evaluate(() => {
      const blob = new Blob(["talkeasy-report"], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "talkeasy-report.txt";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    });
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("talkeasy-report.txt");

    expect(violations, violations.join("\n")).toEqual([]);
  });

  test("service worker registers and activates under worker-src 'self'", async ({ page }) => {
    await page.goto("/");
    const scope = await page.evaluate(async () => {
      if (!("serviceWorker" in navigator)) return null;
      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      return registration.scope;
    });
    expect(scope).toContain("127.0.0.1");

    const manifest = await page.evaluate(async () => {
      const response = await fetch("/manifest.webmanifest");
      return { ok: response.ok, json: await response.json() };
    });
    expect(manifest.ok).toBe(true);
    expect(manifest.json.name).toContain("TalkEasy");
  });

  test("browser submits a blocked-resource violation to the report endpoint", async ({ page }) => {
    await page.goto("/");

    const reportRequest = page.waitForRequest(
      (request) =>
        request.url().includes("/api/csp-report") && request.method() === "POST",
      { timeout: 15_000 },
    );

    // img-src does not allow this origin, so the report-only policy blocks it
    // and instructs the browser to POST a report.
    await page.evaluate(() => {
      const image = document.createElement("img");
      image.src = "https://example.com/talkeasy-csp-probe.png";
      document.body.appendChild(image);
    });

    const request = await reportRequest;
    const body = request.postData() ?? "";
    expect(body).toMatch(/csp-report|csp-violation/);
  });
});
