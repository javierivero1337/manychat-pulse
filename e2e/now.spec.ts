import { expect, test } from "@playwright/test";

test("now loads, opens and closes a thread sheet, keyboard only", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("waiting on staff");
  await expect(page.getByText("Forum data 1 minute old")).toBeVisible();

  const row = page.getByRole("link", { name: /Cursor completely broken after trying to update/ });
  await expect(row).toBeVisible();

  // Tab until the row has focus; no mouse anywhere in this test.
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    if (await row.evaluate((el) => el === document.activeElement)) break;
  }
  await expect(row).toBeFocused();

  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog", { name: "Cursor completely broken after trying to update" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText("The app won't start after an update on Windows. Steps to reproduce follow.")).toBeVisible();
  await expect(sheet.getByRole("link", { name: /Open on forum.cursor.com/ })).toHaveAttribute("href", /\/t\/seed-9002\/9002$/);

  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(row).toBeFocused();
});

test("375px has no horizontal scroll", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  for (const path of ["/", "/design", "/incidents", "/escalations", "/docs-gaps", "/triage", "/regressions", "/feature-requests", "/trends"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${path} scrolls sideways by ${overflow}px`).toBeLessThanOrEqual(0);
  }
});
