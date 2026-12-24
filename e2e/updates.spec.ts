// v0.12: an update waits while a game is open in Kakusei's window, since the
// installer closes it and anything since the last in-game save would be lost.
// The preview offers a pretend update with ?update, and has Emerald open in
// the window with ?update=game.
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

const banner = (page: Page) => page.locator(".update-banner");
const button = (page: Page, name: string) => banner(page).getByRole("button", { name, exact: true });

test("no update, no banner", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".sidebar")).toBeVisible();
  await expect(banner(page)).toHaveCount(0);
});

test("with no game open, Update now updates", async ({ page }) => {
  await page.goto("/?update");
  await expect(banner(page)).toContainText("Kakusei 0.99.0 is available.");
  await button(page, "Update now").click();
  await expect(banner(page)).toContainText("Update failed: The preview can't update itself.");
  await button(page, "Dismiss").click();
  await expect(banner(page)).toHaveCount(0);
});

test("with a game open, the update waits, then says it's still open, and can update anyway", async ({ page }) => {
  await page.goto("/?update=game");
  await button(page, "Update now").click();
  await expect(banner(page)).toContainText("Close Pokemon Emerald first: updating closes Kakusei and its game window");
  await expect(button(page, "Update anyway")).toHaveCount(0);

  // Pressed again with the game still open: say so, rather than the same words again.
  await button(page, "Update now").click();
  await expect(banner(page)).toContainText("Pokemon Emerald is still open. Save in the game and close it");
  await button(page, "Update anyway").click();
  await expect(banner(page)).toContainText("Update failed: The preview can't update itself.");
});

test("Later puts the update off", async ({ page }) => {
  await page.goto("/?update=game");
  await button(page, "Update now").click();
  await expect(banner(page)).toContainText("Close Pokemon Emerald first");
  await button(page, "Later").click();
  await expect(banner(page)).toHaveCount(0);
});

// v0.23: Kakusei left open checks again every six hours, and the version chip
// in the sidebar checks now.
test("the version chip checks now: up to date, or the banner comes back", async ({ page }) => {
  await page.goto("/");
  const chip = page.getByRole("button", { name: /Check for updates/ });
  await chip.click();
  await expect(chip).toContainText("Up to date");
  await expect(banner(page)).toHaveCount(0);

  await page.goto("/?update");
  await button(page, "Later").click();
  await expect(banner(page)).toHaveCount(0);
  await page.getByRole("button", { name: /Check for updates/ }).click();
  await expect(banner(page)).toContainText("Kakusei 0.99.0 is available.");
  await expect(page.getByRole("button", { name: /Check for updates/ })).toContainText("Update found");
});
