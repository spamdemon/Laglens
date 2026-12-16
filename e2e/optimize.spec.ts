// v0.6 against the browser preview's sample PC: the score, hardware limits,
// closing background apps, undoable cleanup and Optimize everything. Each test
// walks one flow, checks names, counts and scores against the action just
// taken, and attaches a screenshot of every state it checks.
import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";

let consoleErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  consoleErrors = [];
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
  page.on("pageerror", (e) => consoleErrors.push(e.message));
  await page.goto("/");
  await page.addStyleTag({ content: ".preview-banner { display: none }" });
});

test.afterEach(() => {
  expect(consoleErrors, "no errors in the console").toEqual([]);
});

const nav = (page: Page, name: string) => page.getByRole("navigation").getByRole("button", { name, exact: true }).click();
const tab = (page: Page, name: string) => page.getByRole("tab", { name }).click();
const toast = (page: Page) => page.locator(".toast");
const dialog = (page: Page, name?: string) => (name ? page.getByRole("dialog", { name }) : page.getByRole("dialog"));
const changeRow = (page: Page, title: string) => page.locator(".change-list li").filter({ hasText: title });
const cleanRow = (page: Page, title: string) =>
  page.locator(".clean-row").filter({ has: page.locator(".clean-title strong", { hasText: new RegExp(`^${title}$`) }) });
const card = (page: Page, title: string) => page.locator(".finding").filter({ hasText: title });
const score = (page: Page) => page.locator(".summary .score-num > span");

async function shot(page: Page, info: TestInfo, state: string, focus?: Locator) {
  if (focus) await focus.scrollIntoViewIfNeeded();
  else await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(250);
  const path = info.outputPath(`${state.replace(/[^a-z0-9]+/gi, "-")}.png`);
  await page.screenshot({ path });
  await info.attach(state, { path, contentType: "image/png" });
}

async function scanned(page: Page) {
  await page.getByRole("button", { name: "Scan my PC" }).click();
  await expect(page.locator(".summary h1")).toBeVisible({ timeout: 10_000 });
}

/** The score the rescan settles on. */
async function settledScore(page: Page) {
  await expect(page.locator(".refreshing")).toHaveCount(0, { timeout: 10_000 });
  return Number(await score(page).textContent());
}

test("hardware limits are listed apart and never cost points", async ({ page }, info) => {
  await scanned(page);
  // 1 fix-now and 7 warnings: 100 - 22 - 7×9. The hard drive (D:) isn't counted.
  await expect(score(page)).toHaveText("15");
  await expect(page.locator(".count.sev-warning strong")).toHaveText("7");
  await expect(page.locator(".hardware-note")).toHaveText(
    "Not counted in your score: D: is a hard drive. Only an upgrade changes that, so you can still reach 100.",
  );
  await expect(card(page, "D: is a hard drive")).toHaveCount(0);
  await tab(page, "Hardware");
  await expect(card(page, "D: is a hard drive").locator(".pill.hardware")).toHaveText("Hardware");
  await expect(page.locator(".tab-note")).toContainText("can still reach 100");
  await shot(page, info, "hardware tab");
});

test("the RAM line (Windows · your apps) sits under its bar, not on it", async ({ page }) => {
  await scanned(page);
  const legend = page.locator(".ram-legend");
  await expect(legend).toContainText("your apps");
  const bar = page.locator(".meter", { hasText: "RAM" }).locator(".bar");
  const [b, l] = [await bar.boundingBox(), await legend.boundingBox()];
  expect(b && l && l.y >= b.y + b.height, "the legend starts below the bar").toBe(true);
});

test("closing background apps frees RAM and undo opens them again", async ({ page }, info) => {
  await scanned(page);
  await expect(page.locator(".ram-legend")).toHaveText("Windows 6.0 GB · your apps 8.0 GB");
  await card(page, "RAM is 88% full").getByRole("button", { name: "Close background apps" }).click();
  const d = dialog(page, "Close background apps");
  await expect(d.locator(".pick-list li")).toHaveCount(6);
  // Biggest first; the safe ones are ticked, Chrome and Steam aren't.
  await expect(d.locator(".pick-title").first()).toContainText("Google Chrome");
  await expect(d.getByRole("checkbox", { name: /Google Chrome/ })).not.toBeChecked();
  await expect(d.getByRole("checkbox", { name: /Discord/ })).toBeChecked();
  await expect(d.getByRole("button", { name: "Close 3 apps (frees about 1.8 GB)" })).toBeVisible();
  await shot(page, info, "close apps dialog");

  await d.getByRole("button", { name: /^Close 3 apps/ }).click();
  await expect(toast(page)).toHaveText("Done: 3 changes made.");
  await expect.poll(() => settledScore(page)).toBe(24); // the RAM warning is gone
  await expect(card(page, "RAM is 88% full")).toHaveCount(0);
  await expect(page.locator(".ram-legend")).toHaveText("Windows 6.0 GB · your apps 6.2 GB");
  await shot(page, info, "after closing apps");

  await nav(page, "Changes");
  const row = changeRow(page, "Closed Discord (0.9 GB of RAM)");
  await expect(row).toContainText("Undo opens it again.");
  await row.getByRole("button", { name: "Undo" }).click();
  await expect(toast(page)).toHaveText("Undone: Closed Discord (0.9 GB of RAM).");
  await expect(row.locator(".tag")).toHaveText("Undone");
  await shot(page, info, "discord reopened");

  // Discord is running again, so it's back on the list; the other two aren't.
  await nav(page, "Scan");
  await card(page, "Google Chrome is using 4.2 GB").getByRole("button", { name: "Close Google Chrome" }).click();
  const again = dialog(page, "Close background apps");
  await expect(again.locator(".pick-list li")).toHaveCount(4);
  await expect(again.getByRole("checkbox", { name: /Discord/ })).toBeChecked();
  await expect(again.getByRole("checkbox", { name: /Google Chrome/ })).toBeChecked(); // the finding's app
  await again.getByRole("button", { name: "Cancel" }).click();
});

test("a cleanup kept for undo can be undone, and freeing the space ends that", async ({ page }, info) => {
  await nav(page, "Clean up");
  await expect(page.locator(".clean-row").first()).toBeVisible({ timeout: 10_000 });
  // C: is nearly full in the sample, so deleting straight away is the default.
  await expect(cleanRow(page, "Temporary files").locator(".tag")).toHaveText(
    "Deleted for good (apps recreate these)",
  );
  await expect(cleanRow(page, "Discord cache")).toContainText("Close Discord first.");
  await page.getByRole("button", { name: /^Clean up / }).click();
  const confirm = dialog(page);
  const keep = confirm.getByRole("checkbox", { name: /Keep them for 3 days/ });
  await expect(keep).not.toBeChecked();
  await expect(confirm).toContainText("Your drive is nearly full");
  await keep.check();
  await expect(confirm).toContainText("Undo in Changes puts them back");
  await shot(page, info, "cleanup confirm keep");
  await confirm.getByRole("button", { name: "Clean up", exact: true }).click();

  await expect(toast(page)).toContainText("Undo it in Changes for 3 days.");
  // Kept files still take space until they're deleted, so it isn't "Freed" yet.
  await expect(page.locator(".result-card .result-big")).toHaveText("Cleaned up 5.1 GB");
  await expect(page.locator(".result-card")).toContainText("kept until");
  await expect(page.locator(".held-card")).toContainText("kept so you can undo");
  await expect(cleanRow(page, "Temporary files")).toHaveCount(0);
  await shot(page, info, "cleanup kept for undo");

  await nav(page, "Changes");
  const row = page.locator(".change-list li").filter({ hasText: /^Cleaned up/ }).first();
  await expect(row).toContainText("can be undone until");
  await row.getByRole("button", { name: "Undo" }).click();
  await expect(toast(page)).toContainText("Undone: Cleaned up");
  await shot(page, info, "cleanup undone");

  await nav(page, "Clean up");
  await page.getByRole("button", { name: "Look again" }).click();
  await expect(cleanRow(page, "Temporary files")).toBeVisible();
  await expect(page.locator(".held-card")).toHaveCount(0);

  // Keep a second cleanup, then free the space: it can't be undone any more.
  await page.getByRole("button", { name: /^Clean up / }).click();
  await dialog(page).getByRole("checkbox", { name: /Keep them for 3 days/ }).check();
  await dialog(page).getByRole("button", { name: "Clean up", exact: true }).click();
  await expect(page.locator(".held-card")).toBeVisible();
  await page.getByRole("button", { name: "Free the space now" }).click();
  await expect(dialog(page)).toContainText("can't be undone any more");
  await shot(page, info, "free space confirm");
  await dialog(page).getByRole("button", { name: "Delete them for good" }).click();
  await expect(toast(page)).toContainText("Those cleanups can't be undone any more.");
  await expect(page.locator(".held-card")).toHaveCount(0);
  await expect(page.locator(".result-card"), "no stale \"kept until\" card").toHaveCount(0);

  await nav(page, "Changes");
  await expect(changeRow(page, "kept for undo").first().locator(".tag")).toHaveText("Can't be undone");
  const freed = page.locator(".change-list li").filter({ hasText: /^Cleaned up/ }).first();
  await expect(freed.locator(".tag")).toHaveText("Copies deleted");
  await expect(freed.getByRole("button", { name: "Undo" })).toHaveCount(0);
  await shot(page, info, "copies deleted");
});

test("optimize everything runs the checklist and undo all puts it back", async ({ page }, info) => {
  await scanned(page);
  await page.getByRole("button", { name: "Optimize everything" }).click();
  const d = dialog(page, "Optimize everything");
  await expect(d.locator(".opt-group h3").first()).toContainText("Close background apps", { timeout: 10_000 });
  await expect(d.getByRole("checkbox", { name: /Close Discord/ })).toBeChecked();
  await expect(d.getByRole("checkbox", { name: /Close Google Chrome/ })).not.toBeChecked();
  await expect(d.getByRole("checkbox", { name: /Switch to 165 Hz/ })).toBeChecked();
  await expect(d.getByRole("checkbox", { name: /Turn off mouse acceleration/ })).not.toBeChecked();
  // Discord's cache is cleaned once Discord is closed; the Recycle Bin is never ticked.
  await expect(d.getByRole("checkbox", { name: /Discord cache/ })).toBeChecked();
  await expect(d.getByRole("checkbox", { name: /^Recycle Bin/ })).not.toBeChecked();
  // The Recycle Bin can never be undone, even when cleaned files are kept; caches can.
  const keep = d.getByRole("checkbox", { name: /Keep cleaned files/ });
  await expect(keep).not.toBeChecked(); // C: is nearly full
  await keep.check();
  await expect(d.locator(".pick-list li").filter({ hasText: /^Recycle Bin/ }).locator(".tag")).toHaveText("Can't be undone");
  await expect(d.locator(".pick-list li").filter({ hasText: /^Temporary files/ }).locator(".tag")).toHaveCount(0);
  await keep.uncheck();
  await expect(d.locator(".manual-list")).toContainText("driver is 15 months old");
  await expect(d.locator(".manual-list")).toContainText("almost full");
  await expect(d.locator(".hw-list")).toHaveText("D: is a hard drive");
  await shot(page, info, "optimize plan");

  const count = Number((await d.getByRole("button", { name: /^Optimize \(/ }).textContent())!.match(/\d+/)![0]);
  await d.getByRole("button", { name: /^Optimize \(/ }).click();
  // The refresh rate asks "Keep this?" like Windows does.
  await expect(dialog(page, "Keep this refresh rate?")).toBeVisible({ timeout: 10_000 });
  await shot(page, info, "optimize keep refresh rate");
  await dialog(page, "Keep this refresh rate?").getByRole("button", { name: "Keep it" }).click();

  const done = dialog(page, "Optimized");
  await expect(done.locator(".opt-stat").last()).toContainText("15 → 64", { timeout: 10_000 });
  await expect(done.locator(".opt-stat").first()).toContainText(/\d+change/);
  await expect(done).toContainText("1.8 GBof RAM freed");
  await expect(done).toContainText("deleted straight away");
  await shot(page, info, "optimize done");
  expect(count).toBeGreaterThan(5);

  await done.getByRole("button", { name: "Undo all of it" }).click();
  // The preview takes 0.3 s per change, one after another (19 here).
  await expect(dialog(page, "Undone")).toContainText("The cleanup stays done", { timeout: 15_000 });
  await expect(toast(page)).toHaveText("Undone: everything is back the way it was.");
  await shot(page, info, "optimize undone");
  await dialog(page, "Undone").getByRole("button", { name: "Done" }).click();
  await expect.poll(() => settledScore(page)).toBe(15);
});
