// v0.35 Auto clicker, against the browser preview (src/clicker/demo.ts): the sample recordings,
// the clicker's settings and their checks, clicking until stopped or for a count, recording
// (the new one becomes the one the Play hotkey plays), playing a number of times, editing,
// files, deleting with a question first, Roblox stay-awake, Family's rule and the tiny bar.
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

async function open(page: Page, query = "") {
  await page.goto(`/${query}`);
  await page.addStyleTag({ content: ".preview-banner { display: none }" });
  await page.getByRole("navigation").getByRole("button", { name: "Auto clicker", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Auto clicker", level: 1 })).toBeVisible();
}
const now = (page: Page) => page.locator(".clicker-now");
const item = (page: Page, name: string) => page.getByRole("list", { name: "Recordings" }).getByRole("listitem").filter({ has: page.getByText(name, { exact: true }) });
const toast = (page: Page) => page.locator(".toast");
/** Changes a setting and waits for it to be saved. */
async function noWait(page: Page) {
  await page.getByRole("combobox", { name: /Wait before starting/ }).selectOption("0");
  await page.waitForTimeout(500);
}

test("the sample: two recordings, the chosen one, and the hotkeys on the buttons", async ({ page }) => {
  await open(page);
  await expect(now(page)).toContainText("Ready.");
  await expect(page.getByRole("button", { name: "Start clicking (F6)" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Record (F8)" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Play “Mine and sell” (F9)" })).toBeEnabled();
  await expect(page.getByRole("list", { name: "Recordings" }).getByRole("listitem")).toHaveCount(2);
  // Newest first.
  await expect(page.getByRole("list", { name: "Recordings" }).getByRole("listitem").first()).toContainText("Cast and reel");
  await expect(item(page, "Mine and sell")).toContainText("5.2 s · 27 steps · 7 clicks · 3 key presses · made 3 d ago · played 14 times");
  await expect(item(page, "Cast and reel")).toContainText("20 s · 20 steps · 4 clicks · 4 key presses");
  await expect(page.getByRole("radio", { name: "Play hotkey plays “Mine and sell”" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("radio", { name: "Play hotkey plays “Cast and reel”" })).toHaveAttribute("aria-checked", "false");
  await expect(page.getByText("About 10 clicks a second.")).toBeVisible();
  // Its honest limits are on the page.
  await expect(page.getByText(/Many online games forbid auto clickers and macros/)).toBeVisible();
  await expect(page.getByText(/Roblox's rules don't allow software that gives an unfair advantage/)).toBeVisible();
});

test("the clicker's settings are checked before they're saved", async ({ page }) => {
  await open(page);
  const ms = page.getByRole("spinbutton", { name: "Milliseconds", exact: true });
  await ms.fill("0");
  await expect(page.getByRole("alert")).toHaveText("The time between clicks must be from 1 millisecond to 24 hours.");
  await expect(page.getByRole("button", { name: /^Start clicking/ })).toBeDisabled();
  await ms.fill("40");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByText("About 25 clicks a second.")).toBeVisible();
  await page.getByRole("spinbutton", { name: "Random variation in milliseconds" }).fill("30");
  await expect(page.getByRole("alert")).toHaveText("The random bit can be at most half the time between clicks.");
  await page.getByRole("spinbutton", { name: "Random variation in milliseconds" }).fill("20");
  await page.getByRole("radio", { name: "Double click" }).click();
  await page.getByRole("spinbutton", { name: "Hold each click in milliseconds" }).fill("20");
  await expect(page.getByRole("alert")).toHaveText("Holding each click must be shorter than the time between clicks, and at most a second.");
  await page.getByRole("spinbutton", { name: "Hold each click in milliseconds" }).fill("10");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByText("About 50 clicks a second.")).toBeVisible();
  // Two hotkeys on one key.
  await page.getByRole("combobox", { name: "Key: Stop anything" }).selectOption("F6");
  await expect(page.getByRole("alert")).toHaveText("F6 is used twice: each hotkey needs its own key.");
  await page.getByRole("combobox", { name: "Key: Stop anything" }).selectOption("F10");
  await page.getByRole("checkbox", { name: "Ctrl" }).first().check();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start clicking (Ctrl+F6)" })).toBeVisible();
  // It's kept.
  await page.waitForTimeout(500);
  await page.getByRole("navigation").getByRole("button", { name: "Chess", exact: true }).click();
  await page.getByRole("navigation").getByRole("button", { name: "Auto clicker", exact: true }).click();
  await expect(page.getByRole("spinbutton", { name: "Milliseconds", exact: true })).toHaveValue("40");
  await expect(page.getByRole("button", { name: "Start clicking (Ctrl+F6)" })).toBeVisible();
});

test("clicking: a wait to get to the game, then clicks until stopped, or a count", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Start clicking (F6)" }).click();
  await expect(now(page)).toContainText(/Starting in [1-3] s: get to your game\./);
  await expect(now(page)).toContainText(/Clicking: \d+ clicks so far\./, { timeout: 6000 });
  // While it runs, nothing else starts and the settings are locked.
  await expect(page.getByRole("button", { name: "Record (F8)" })).toBeDisabled();
  await expect(page.getByRole("spinbutton", { name: "Milliseconds", exact: true })).toBeDisabled();
  await now(page).getByRole("button", { name: "Stop (F10)" }).click();
  await expect(now(page)).toHaveText("Ready.");

  await noWait(page);
  await page.getByRole("spinbutton", { name: "How many clicks" }).fill("5");
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Start clicking (F6)" }).click();
  await expect(now(page)).toContainText("Done: 5 clicks.", { timeout: 6000 });
});

test("recording: the new one is saved, listed and becomes the one the Play hotkey plays", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Record (F8)" }).click();
  await expect(now(page)).toContainText(/Recording: \d+ things kept\. Kakusei's own windows aren't recorded\./);
  await page.waitForTimeout(600);
  await now(page).getByRole("button", { name: /^Stop/ }).click();
  await expect(now(page)).toContainText("Saved “Recording 1”: 27 steps.");
  await expect(item(page, "Recording 1")).toContainText("27 steps · 7 clicks · 3 key presses · made just now");
  // Found in a screenshot: the Play button and the ● stayed on the old recording.
  await expect(page.getByRole("button", { name: "Play “Recording 1” (F9)" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Play hotkey plays “Recording 1”" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("radio", { name: "Play hotkey plays “Mine and sell”" })).toHaveAttribute("aria-checked", "false");

  // Keys off: the next one keeps only the mouse.
  await page.getByRole("switch", { name: /Record keys/ }).uncheck();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Record (F8)" }).click();
  await page.waitForTimeout(600);
  await now(page).getByRole("button", { name: /^Stop/ }).click();
  await expect(now(page)).toContainText("Saved “Recording 2”: 21 steps.");
  await expect(item(page, "Recording 2")).toContainText("0 key presses");
});

test("playing a chosen recording a number of times, and its play count", async ({ page }) => {
  await open(page);
  await noWait(page);
  await page.getByRole("spinbutton", { name: "Times to play" }).fill("2");
  await page.waitForTimeout(500);
  await item(page, "Cast and reel").getByRole("button", { name: "Play", exact: true }).click();
  await expect(now(page)).toContainText(/Playing “Cast and reel”: step \d+ of 20, time [12] of 2\./);
  await expect(now(page)).toContainText("Played it 2 times.", { timeout: 8000 });
  await expect(item(page, "Cast and reel")).toContainText("played 4 times");
  // Playing it made it the chosen one.
  await expect(page.getByRole("button", { name: "Play “Cast and reel” (F9)" })).toBeVisible();
});

test("editing: rename, take out the mouse moves, change a wait", async ({ page }) => {
  await open(page);
  await item(page, "Mine and sell").getByRole("button", { name: "Edit" }).click();
  const dlg = page.getByRole("dialog", { name: "Edit “Mine and sell”" });
  await expect(dlg.getByText("27 steps, 5.2 s long.", { exact: false })).toBeVisible();
  await expect(dlg.getByRole("list", { name: "Steps" }).getByRole("listitem").first()).toContainText("1W down");
  await expect(dlg.getByRole("list", { name: "Steps" }).getByRole("listitem").nth(3)).toContainText("Left button down at 960, 600");
  await dlg.getByRole("button", { name: "Remove all 7 mouse moves" }).click();
  await expect(dlg.getByText("20 steps,", { exact: false })).toBeVisible();
  await dlg.getByRole("spinbutton", { name: "Wait before step 2", exact: true }).fill("700");
  await dlg.getByRole("button", { name: "Remove step 1", exact: true }).click();
  await expect(dlg.getByText("19 steps,", { exact: false })).toBeVisible();
  // A name is needed.
  await dlg.getByRole("textbox").fill("  ");
  await dlg.getByRole("button", { name: "Save" }).click();
  await expect(dlg.getByRole("alert")).toHaveText("Give the recording a name.");
  await dlg.getByRole("textbox").fill("Ore run");
  await dlg.getByRole("button", { name: "Save" }).click();
  await expect(dlg).toHaveCount(0);
  await expect(toast(page)).toContainText("Saved “Ore run”: 19 steps.");
  await expect(item(page, "Ore run")).toContainText("19 steps · 7 clicks · 2 key presses · made 3 d ago · played 14 times");
  await expect(page.getByRole("button", { name: "Play “Ore run” (F9)" })).toBeVisible();
});

test("files: saving warns it isn't encrypted, opening adds one, deleting asks first", async ({ page }) => {
  await open(page);
  await item(page, "Mine and sell").getByRole("button", { name: "Save to a file" }).click();
  const save = page.getByRole("dialog", { name: "Save “Mine and sell” to a file?" });
  await expect(save).toContainText("The file isn't encrypted: anyone who has it can see every key and click it holds.");
  await save.getByRole("button", { name: "Choose where…" }).click();
  await expect(toast(page)).toContainText("Saved “Mine and sell” to Mine and sell.kakusei-macro.");

  await page.getByRole("button", { name: "Open a file…" }).click();
  await expect(toast(page)).toContainText("Added “Jump and spin”: 20 steps.");
  await expect(item(page, "Jump and spin")).toContainText("20 steps · 0 clicks · 10 key presses · made just now");

  await item(page, "Mine and sell").getByRole("button", { name: "Delete" }).click();
  const del = page.getByRole("dialog", { name: "Delete “Mine and sell”?" });
  await expect(del).toContainText("It can't be undone.");
  await del.getByRole("button", { name: "Keep it" }).click();
  await expect(item(page, "Mine and sell")).toHaveCount(1);
  await item(page, "Mine and sell").getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog", { name: "Delete “Mine and sell”?" }).getByRole("button", { name: "Delete for good" }).click();
  await expect(toast(page)).toContainText("Deleted “Mine and sell”.");
  await expect(item(page, "Mine and sell")).toHaveCount(0);
  // It was the chosen one: the Play hotkey has nothing to play until another is picked.
  await expect(page.getByRole("button", { name: "Play (F9)" })).toBeDisabled();
  await page.getByRole("radio", { name: "Play hotkey plays “Cast and reel”" }).click();
  await expect(page.getByRole("button", { name: "Play “Cast and reel” (F9)" })).toBeEnabled();
});

test("Roblox stay-awake notices Roblox and counts down to the next nudge", async ({ page }) => {
  await open(page);
  const card = page.getByRole("region", { name: "Roblox stay-awake" });
  await expect(card.getByRole("status")).toHaveText("Off.");
  await card.getByRole("switch", { name: "Keep Roblox from kicking me for being idle" }).check();
  await expect(card.getByRole("status")).toContainText(/Roblox is open\. Next nudge in 0:[0-5]\d/);
  await expect(card.getByRole("combobox", { name: "Nudge every" })).toHaveValue("15");
  await expect(card.getByRole("radio", { name: "A hair of mouse movement" })).toHaveAttribute("aria-checked", "true");
  await card.getByRole("radio", { name: "A jump (Space)" }).click();
  await expect(card.getByRole("switch", { name: "Bring Roblox forward for a moment" })).toBeChecked();
  await expect(card.getByRole("switch", { name: "Keep the PC awake while Roblox is open" })).toBeChecked();
  await card.getByRole("combobox", { name: "Nudge every" }).selectOption("19");
  await page.waitForTimeout(500);
  // Kept after leaving the page.
  await page.getByRole("navigation").getByRole("button", { name: "Chess", exact: true }).click();
  await page.getByRole("navigation").getByRole("button", { name: "Auto clicker", exact: true }).click();
  await expect(card.getByRole("combobox", { name: "Nudge every" })).toHaveValue("19");
  await expect(card.getByRole("radio", { name: "A jump (Space)" })).toHaveAttribute("aria-checked", "true");
  await card.getByRole("switch", { name: "Keep Roblox from kicking me for being idle" }).uncheck();
  await expect(card.getByRole("status")).toHaveText("Off.");
});

test("Family controls can turn the auto clicker off on this PC", async ({ page }) => {
  await page.goto("/?family");
  await page.addStyleTag({ content: ".preview-banner { display: none }" });
  await page.getByRole("navigation").getByRole("button", { name: "Family", exact: true }).click();
  await page.getByLabel("Family password").fill("family-demo");
  await page.getByLabel("Family password").press("Enter");
  await page.getByRole("switch", { name: /Turn off the auto clicker/ }).check();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(toast(page)).toContainText("Rules saved.", { timeout: 10_000 });

  await page.getByRole("navigation").getByRole("button", { name: "Auto clicker", exact: true }).click();
  await expect(page.getByText("Family controls turned the auto clicker off on this PC.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start clicking (F6)" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Record (F8)" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Show the tiny bar" })).toBeDisabled();
});

test("stopping a recording before anything happened says so and saves nothing", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Record (F8)" }).click();
  await now(page).getByRole("button", { name: /^Stop/ }).click();
  await expect(now(page)).toContainText("Nothing was recorded. Kakusei's own windows aren't recorded: do it in another app or game.");
  await expect(page.getByRole("list", { name: "Recordings" }).getByRole("listitem")).toHaveCount(2);
});

test("the tiny bar: what runs, and Stop always in reach", async ({ page }) => {
  await page.setViewportSize({ width: 420, height: 60 });
  await page.goto("/?bar=1");
  const bar = page.locator(".clickbar");
  await expect(bar.getByRole("status")).toHaveText("Ready.");
  await expect(bar.getByRole("button", { name: "Hide the bar" })).toBeVisible();
  await bar.getByRole("button", { name: "●" }).click();
  await expect(bar.getByRole("status")).toContainText(/Recording: [1-9]\d* things kept/);
  // It can't be hidden while recording.
  await expect(bar.getByRole("button", { name: "Hide the bar" })).toHaveCount(0);
  await bar.getByRole("button", { name: "■ Stop" }).click();
  await expect(bar.getByRole("status")).toHaveText("Saved “Recording 1”: 27 steps.");
  await expect(bar.getByRole("button", { name: "Hide the bar" })).toBeVisible();
  await expect(bar.getByRole("button", { name: "▶" })).toBeEnabled();
});
