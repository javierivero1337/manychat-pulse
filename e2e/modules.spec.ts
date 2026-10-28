import { expect, test } from "@playwright/test";

async function tabTo(page: import("@playwright/test").Page, target: import("@playwright/test").Locator) {
  for (let i = 0; i < 80; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

test("incidents: open burst, open thread, escape back, keyboard only", async ({ page }) => {
  await page.goto("/incidents");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("1 burst in 7 days");
  await expect(page.getByText("36 min ahead of status page")).toBeVisible();

  const card = page.getByRole("button", { name: /Grok Bot computer unresponsive/ });
  await tabTo(page, card);
  await page.keyboard.press("Enter");

  const cluster = page.getByRole("dialog", { name: /Grok Bot computer unresponsive/ });
  await expect(cluster).toBeVisible();
  const row = cluster.getByRole("link", { name: /unresponsive, shell and file reads hang \(2\)/ });
  await expect(row).toBeVisible();
  await tabTo(page, row);
  await page.keyboard.press("Enter");

  const thread = page.getByRole("dialog", { name: "Grok Bot computer unresponsive, shell and file reads hang (2)" });
  await expect(thread).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(thread).toBeHidden();
  await expect(cluster).toBeVisible();
  await expect(row).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(cluster).toBeHidden();
  await expect(card).toBeFocused();
});

test("escalations: reasons visible and sheet opens", async ({ page }) => {
  await page.goto("/escalations");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("part of an outage");
  const inOutage = page.getByRole("listitem").filter({ hasText: "Part of an outage" }).first();
  await expect(inOutage).toBeVisible();
  await inOutage.getByRole("link").click();
  await expect(page.getByRole("dialog")).toBeVisible();
});
