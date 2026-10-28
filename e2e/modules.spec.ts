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

test("docs gaps: open issue, copy draft, escape back", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/docs-gaps");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("1 recurring issue");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("1 has no help article");

  const row = page.getByRole("button", { name: "Plugin authors can't find how to publish an update" });
  await tabTo(page, row);
  await page.keyboard.press("Enter");

  const sheet = page.getByRole("dialog", { name: "Plugin authors can't find how to publish an update" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText("No help article")).toBeVisible();
  const article = sheet.getByRole("region", { name: "Drafted help article" });
  await expect(article).toContainText("Publish a new version of your plugin");
  await article.getByRole("button", { name: "Copy draft" }).click();
  await expect(article.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("# Publish a new version of your plugin");

  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(row).toBeFocused();
});

test("triage: open, copy reply, escape back", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/triage");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("missing details");
  const row = page.getByRole("link", { name: /Grok Bot computer frozen for 26\+ hours/ });
  await expect(page.getByRole("listitem").filter({ has: row }).getByText("Needs version")).toBeVisible();
  await tabTo(page, row);
  await page.keyboard.press("Enter");

  const sheet = page.getByRole("dialog", { name: /Grok Bot computer frozen/ });
  const reply = sheet.getByRole("region", { name: "Suggested reply" });
  await expect(reply).toContainText("App version");
  await tabTo(page, reply.getByRole("button", { name: "Copy draft" }));
  await page.keyboard.press("Enter");
  await expect(reply.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("Thanks for the report");

  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(row).toBeFocused();
});

test("regressions: flagged row opens its threads", async ({ page }) => {
  await page.goto("/regressions");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("1 version doubled its bug rate");
  const row = page.getByRole("listitem").filter({ hasText: "3.27 vs 3.26" });
  await expect(row.getByText(/× · flagged/)).toBeVisible();
  const open = row.getByRole("button", { name: "Agent" });
  await tabTo(page, open);
  await page.keyboard.press("Enter");

  const sheet = page.getByRole("dialog", { name: "Agent 3.27" });
  await expect(sheet.getByRole("link", { name: /Agent stops mid-edit on 3\.27/ })).toHaveCount(4);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(open).toBeFocused();
});

test("feature requests: open ask shows feature breakdown", async ({ page }) => {
  await page.goto("/feature-requests");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("1 request asked more than once");
  const ask = page.getByRole("button", { name: "Beta release channels for plugins" });
  await tabTo(page, ask);
  await page.keyboard.press("Enter");

  const sheet = page.getByRole("dialog", { name: "Beta release channels for plugins" });
  await expect(sheet.getByText("Already possible")).toBeVisible();
  await expect(sheet.getByRole("region", { name: "Suggested reply" })).toBeVisible();
  await expect(sheet.getByRole("region", { name: "Drafted help article" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(ask).toBeFocused();
});

test("escalations: filter by area and reload keeps it", async ({ page }) => {
  await page.goto("/escalations");
  const chip = page.getByRole("group", { name: "Area" }).getByRole("button", { name: /^Install & update/ });
  await tabTo(page, chip);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\?area=Install\+%26\+update$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("1 open Install & update support thread, ranked");
  await expect(page.getByRole("link", { name: /Cursor completely broken/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Grok Bot computer frozen/ })).toHaveCount(0);

  await page.reload();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Install & update");
});

test("trends: open an area, open a cluster, escape back", async ({ page }) => {
  await page.goto("/trends");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("1 area rising this week");
  const area = page.getByRole("button", { name: "Grok Bot", exact: true });
  await tabTo(page, area);
  await page.keyboard.press("Enter");

  const sheet = page.getByRole("dialog", { name: "Grok Bot" });
  await expect(sheet).toBeVisible();
  const issue = sheet.getByRole("button", { name: /Grok Bot computer unresponsive/ });
  await tabTo(page, issue);
  await page.keyboard.press("Enter");

  const cluster = page.getByRole("dialog", { name: /Grok Bot computer unresponsive/ });
  await expect(cluster).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(cluster).toBeHidden();
  await expect(sheet).toBeVisible();
  await expect(issue).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(area).toBeFocused();
});

test("now: across pulse opens a module", async ({ page }) => {
  await page.goto("/");
  const index = page.getByRole("region", { name: "Across Pulse" });
  const trends = index.getByRole("link", { name: /^Trends/ });
  await expect(trends).toContainText("1 area rising this week");
  await expect(index.getByRole("link")).toHaveCount(7);
  await tabTo(page, trends);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/trends$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("rising this week");
});
