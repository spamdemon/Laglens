// v0.12 first-run agreement: the Terms of Use and Privacy notice, shown before
// anything else until they're agreed to. The preview has agreed already unless
// it's opened with ?terms.
import { expect, test, type Page } from "@playwright/test";

let consoleErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  consoleErrors = [];
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
  page.on("pageerror", (e) => consoleErrors.push(e.message));
});

test.afterEach(() => {
  expect(consoleErrors, "no errors in the console").toEqual([]);
});

const gate = (page: Page) => page.getByRole("dialog", { name: "Welcome to Kakusei" });
const agree = (page: Page) => page.getByRole("button", { name: "Agree and start" });

test("the agreement comes first, and Agree waits for the tick", async ({ page }) => {
  await page.goto("/?terms");
  await expect(gate(page)).toBeVisible();
  await expect(page.locator(".sidebar")).toHaveCount(0);
  await expect(gate(page)).toContainText("version 5, 22 December 2026");
  await expect(gate(page)).toContainText("costs money for each question");

  // The files' hard-wrapped lines flow as one paragraph.
  const terms = page.getByRole("tabpanel", { name: "Terms of Use" });
  await expect(terms).toContainText("They're written to be read.");
  await page.getByRole("tab", { name: "Privacy notice" }).click();
  await expect(page.getByRole("tabpanel", { name: "Privacy notice" })).toContainText("What stays on your PC");

  await expect(agree(page)).toBeDisabled();
  await page.getByRole("button", { name: "Don't agree and close" }).click();
  await expect(page.getByRole("alert")).toContainText("The preview can't close itself");
  await expect(page.locator(".sidebar")).toHaveCount(0);

  await page.getByLabel("I've read and agree").check();
  await agree(page).click();
  await expect(page.locator(".sidebar")).toBeVisible();
  await expect(gate(page)).toHaveCount(0);
});

test("without ?terms the preview has agreed already", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".sidebar")).toBeVisible();
  await expect(gate(page)).toHaveCount(0);
});

test("Agree and start stays in view in the smallest window", async ({ page }) => {
  for (const height of [620, 480]) {
    await page.setViewportSize({ width: 900, height });
    await page.goto("/?terms");
    await expect(agree(page)).toBeInViewport({ ratio: 1 });
    await expect(page.getByLabel("I've read and agree")).toBeInViewport({ ratio: 1 });
  }
});

test("the Legal window opens the full Terms and Privacy notice", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Legal", exact: true }).click();
  const legal = page.getByRole("dialog", { name: "Legal" });
  await expect(legal).toContainText("Terms of Use and Privacy");
  await legal.getByRole("button", { name: "Terms of Use" }).click();
  const doc = page.getByRole("dialog", { name: "Terms of Use" });
  await expect(doc).toContainText("Kakusei Terms of Use");
  await doc.getByRole("button", { name: "Privacy notice" }).click();
  await expect(page.getByRole("dialog", { name: "Privacy notice" })).toContainText("Kakusei Privacy notice");
  await page.getByRole("button", { name: "Back" }).click();
  await expect(legal).toContainText("Not affiliated");
});
