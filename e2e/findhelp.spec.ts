import { test, expect } from "@playwright/test";
import { registerAccount } from "./fixtures";

test.describe("Find Help safety", () => {
  test.beforeEach(async ({ page }) => {
    await registerAccount(page);
  });

  test("shows verified helplines with sources and never the withdrawn Vandrevala number", async ({ page }) => {
    await page.goto("/help");
    await expect(page.locator("main h1").first()).toBeVisible();
    await expect(page.getByText("Emergency Helplines", { exact: false })).toBeVisible();

    const main = page.locator("main");
    await expect(main).not.toContainText("1860-2662-345");
    await expect(main).toContainText("+91 9999 666 555");
    await expect(main).toContainText("Mon-Sat 8:00am-9:00pm IST");

    const vandrevala = page.getByTestId("emergency-vandrevala-foundation");
    await expect(vandrevala).toContainText("Verified 2026-12-08");
    await expect(vandrevala.getByRole("link", { name: /Vandrevala Foundation contact page/i })).toHaveAttribute(
      "href",
      /vandrevalafoundation\.com/,
    );

    const icall = page.getByTestId("emergency-icall-tiss");
    await expect(icall).toContainText("Mon-Sat 8:00am-9:00pm IST");
    await expect(icall).toContainText("Last verified: 2026-12-08");

    const teleManas = page.getByTestId("emergency-tele-manas");
    await expect(teleManas).toContainText("Secondary evidence only");
    await expect(teleManas).toContainText("could not be reached");
    await expect(teleManas).toContainText("Last verified: not verified in this audit");
  });
});
