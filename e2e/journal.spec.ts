// v0.14 Journal, against the browser preview (src/demo.ts): setting one up,
// the lock screen and its wrong-password wait, writing with autosave, the
// Trash, saving as text, Memories, Protection (password, recovery key,
// backups) and every way it locks itself.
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
  await page.getByRole("navigation").getByRole("button", { name: "Journal", exact: true }).click();
}
const toast = (page: Page) => page.locator(".toast");
const item = (page: Page, text: string) => page.locator(".journal-item", { hasText: text });
const locked = (page: Page) => page.getByRole("heading", { name: "Your journal is locked" });

async function unlock(page: Page, password = "kakusei-demo") {
  await page.getByLabel("Journal password").fill(password);
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByRole("tab", { name: "Write" })).toBeVisible();
}

test("a new journal: password rules, the recovery key shown once, then it opens empty", async ({ page }) => {
  await open(page, "?journal=new");
  await expect(page.getByRole("heading", { name: "Make your journal" })).toBeVisible();

  await page.getByLabel("Journal password").fill("short");
  await expect(page.locator(".pw-meter")).toContainText("Too short");
  await page.getByRole("button", { name: "Make my journal" }).click();
  await expect(page.getByRole("alert")).toContainText("at least 8 characters");

  await page.getByLabel("Journal password").fill("blue tiger river lamp");
  await expect(page.locator(".pw-meter")).toContainText("Strong");
  await page.getByLabel("Type it again").fill("blue tiger river lamb");
  await page.getByRole("button", { name: "Make my journal" }).click();
  await expect(page.getByRole("alert")).toHaveText("The two passwords don't match.");

  await page.getByLabel("Type it again").fill("blue tiger river lamp");
  await page.getByRole("button", { name: "Make my journal" }).click();
  const key = page.getByLabel("Recovery key", { exact: true });
  await expect(key).toHaveText(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){7}$/);
  const recoveryKey = (await key.textContent())!;
  // It can't be skipped without saying it's been kept.
  await expect(page.getByRole("button", { name: "Open my journal" })).toBeDisabled();
  await page.getByLabel("I've saved my recovery key somewhere safe").check();
  await page.getByRole("button", { name: "Open my journal" }).click();

  await expect(page.getByText("Nothing yet. Start with today's entry, or dump a thought above.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^All/ })).toContainText("0");

  // The new password opens it and the recovery key sets a new one.
  await page.getByRole("button", { name: "Lock", exact: true }).click();
  await expect(locked(page)).toBeVisible();
  await page.getByRole("button", { name: "Forgot it? Use your recovery key" }).click();
  await page.getByLabel("Recovery key", { exact: true }).fill(recoveryKey.toLowerCase().replace(/-/g, " "));
  await page.getByLabel("New journal password").fill("green apple door kite");
  await page.getByLabel("Type it again").fill("green apple door kite");
  await page.getByRole("button", { name: "Open and set the new password" }).click();
  await expect(page.getByRole("tab", { name: "Write" })).toBeVisible();
  await page.getByRole("button", { name: "Lock", exact: true }).click();
  await page.getByLabel("Journal password").fill("blue tiger river lamp");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByRole("alert")).toHaveText("That isn't the journal password.");
  await unlock(page, "green apple door kite");
});

test("wrong passwords make it wait, and are listed once it's open", async ({ page }) => {
  await open(page);
  await expect(locked(page)).toBeVisible();
  await expect(page.getByText("In this preview the password is kakusei-demo.")).toBeVisible();

  for (let i = 1; i <= 2; i++) {
    await page.getByLabel("Journal password").fill(`wrong ${i}`);
    await page.getByRole("button", { name: "Unlock" }).click();
    await expect(page.getByRole("alert")).toHaveText("That isn't the journal password.");
  }
  await page.getByLabel("Journal password").fill("wrong 3");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByRole("alert")).toHaveText("That isn't the journal password. Wait 5 seconds before trying again.");
  await expect(page.getByLabel("Journal password")).toBeDisabled();
  await expect(page.locator(".lock-wait")).toBeVisible();
  // The wait runs out by itself.
  await expect(page.getByLabel("Journal password")).toBeEnabled({ timeout: 8000 });
  await unlock(page);

  await expect(page.locator(".journal-notice")).toContainText("3 wrong passwords were tried since your journal was last unlocked.");
  await page.getByRole("tab", { name: "Protection" }).click();
  // 3 now, and 1 from before in the sample journal.
  await expect(page.locator(".journal-wrong")).toHaveText("4 wrong passwords in this list. If that wasn't you, change your password.");
  await expect(page.locator(".access-log li").first()).toContainText("Opened with the password");
  await expect(page.locator(".access-log li.warn")).toHaveCount(4);
});

test("writing: it saves as you type, dumps go to Dumps, the Trash keeps things, and #tags find them", async ({ page }) => {
  await open(page, "?journal=open");
  await expect(page.getByRole("button", { name: /^All/ })).toContainText("59");

  await page.getByRole("button", { name: "New note", exact: true }).first().click();
  await expect(page.locator(".save-state")).toHaveText("Not saved yet");
  await page.getByLabel("Title").fill("Birthday gift ideas");
  await page.getByLabel("Entry").fill("A sketchbook for Mo.");
  await page.getByLabel("Tags, separated by commas").fill("friends, #gifts");
  await expect(page.locator(".save-state")).toHaveText("Saved · encrypted");
  await expect(item(page, "Birthday gift ideas")).toContainText("#friends #gifts");
  await expect(page.getByRole("button", { name: /^Notes/ })).toContainText("4");
  // Typing more updates the same entry, not a new one.
  await page.getByLabel("Entry").fill("A sketchbook for Mo. Headphones for Kai?");
  await expect(page.locator(".save-state")).toHaveText("Saved · encrypted");
  await expect(page.getByRole("button", { name: /^All/ })).toContainText("60");

  await page.getByLabel("Quick dump").fill("drink water, stop doomscrolling");
  await page.getByLabel("Quick dump").press("Control+Enter");
  await expect(toast(page)).toContainText("Dumped. It's in Dumps, encrypted.");
  await expect(page.getByLabel("Quick dump")).toHaveValue("");
  await expect(page.getByRole("button", { name: /^Dumps/ })).toContainText("3");

  await page.getByLabel("Search the journal").fill("#gif");
  await expect(page.locator(".journal-item")).toHaveCount(1);
  await page.getByLabel("Search the journal").fill("");

  await item(page, "Birthday gift ideas").click();
  await page.getByRole("button", { name: "Move to Trash" }).click();
  await expect(toast(page)).toContainText("Moved to the Trash. It's kept there 30 days.");
  await expect(item(page, "Birthday gift ideas")).toHaveCount(0);
  await page.getByRole("button", { name: /^Trash/ }).click();
  await item(page, "Birthday gift ideas").click();
  await page.getByRole("button", { name: "Put it back" }).click();
  await expect(toast(page)).toContainText('Put back: "Birthday gift ideas".');

  await page.getByRole("button", { name: /^Trash/ }).click();
  await item(page, "Old shopping list").click();
  await page.getByRole("button", { name: "Delete for good…" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete for good" }).click();
  await expect(toast(page)).toContainText('Deleted "Old shopping list" for good.');
  await expect(page.getByText("The Trash is empty.")).toBeVisible();

  // Saving as text says first that the file isn't encrypted.
  await page.getByRole("button", { name: /^All/ }).click();
  await item(page, "Birthday gift ideas").click();
  await page.getByRole("button", { name: "Save as text…" }).click();
  await expect(page.getByRole("dialog")).toContainText("That file isn't encrypted");
  await page.getByRole("dialog").getByRole("button", { name: "Save as text…" }).click();
  await expect(toast(page)).toContainText("Saved Birthday gift ideas.md. Remember it isn't encrypted.");
});

test("today's entry opens the one already written today, with its mood", async ({ page }) => {
  await open(page, "?journal=open");
  await page.getByRole("button", { name: "Today's entry", exact: true }).click();
  await expect(page.getByLabel("Title")).toHaveValue("Second boss, finally");
  await expect(page.getByRole("button", { name: "Good", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Great", exact: true }).click();
  await expect(page.locator(".save-state")).toHaveText("Saved · encrypted");
  await expect(page.locator(".journal-item.active")).toContainText("Second boss, finally");
  await expect(page.locator(".journal-item.active")).toContainText("😄");
  await expect(page.locator(".journal-filters").getByRole("button", { name: /^Journal/ })).toContainText("54");
});

test("memories: the streak, the calendar and a year ago open entries", async ({ page }) => {
  await open(page, "?journal=open");
  await page.getByRole("tab", { name: "Memories" }).click();
  await expect(page.locator(".stat-card").first()).toContainText("8");
  await expect(page.locator(".stat-card").first()).toContainText("days in a row");
  await expect(page.locator(".cal-day.today")).toHaveClass(/\bon\b/);
  await page.locator(".back-col", { hasText: "A year ago" }).getByRole("button", { name: /First day with the new PC/ }).click();
  await expect(page.getByRole("tab", { name: "Write" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByLabel("Title")).toHaveValue("First day with the new PC");
});

test("protection: a backup opens with its password, the password changes, and a new recovery key replaces the old", async ({ page }) => {
  await open(page, "?journal=open");
  await page.getByRole("tab", { name: "Protection" }).click();
  await expect(page.locator(".journal-backups li")).toHaveCount(7);
  await expect(page.locator(".journal-backups li").first()).toContainText("KB");

  await page.getByRole("button", { name: "Save an encrypted copy…" }).click();
  await expect(toast(page)).toContainText("Saved My journal.kakusei-journal. It's encrypted");
  await expect(page.locator(".access-log li").first()).toContainText("Encrypted copy saved");

  await page.getByRole("button", { name: "Open a backup file…" }).click();
  await page.getByRole("dialog").getByLabel("The backup's journal password or recovery key").fill("not it at all");
  await page.getByRole("dialog").getByRole("button", { name: "Bring them back" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText("That isn't this backup's password or recovery key.");
  await page.getByRole("dialog").getByLabel("The backup's journal password or recovery key").fill("kakusei-demo");
  await page.getByRole("dialog").getByRole("button", { name: "Bring them back" }).click();
  await expect(toast(page)).toContainText("Brought back 1 entry.");

  await page.getByRole("button", { name: "Change password…" }).click();
  await page.getByLabel("Current password").fill("kakusei-demo");
  await page.getByLabel("New password").fill("purple elephant kite");
  await page.getByLabel("Type it again").fill("purple elephant kite");
  await page.getByRole("dialog").getByRole("button", { name: "Change password" }).click();
  await expect(toast(page)).toContainText("Password changed.");

  await page.getByRole("button", { name: "Make a new recovery key…" }).click();
  await page.getByRole("button", { name: "Make a new key" }).click();
  const dialog = page.getByRole("dialog", { name: "Your new recovery key" });
  await expect(dialog.getByLabel("Recovery key", { exact: true })).toHaveText(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){7}$/);
  await dialog.getByLabel("I've saved my recovery key somewhere safe").check();
  await dialog.getByRole("button", { name: "Done" }).click();
  // Still on Protection, with both changes in the log.
  await expect(page.getByRole("tab", { name: "Protection" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".access-log li").first()).toContainText("New recovery key made");
  await expect(page.locator(".access-log")).toContainText("Password changed");

  await page.getByRole("button", { name: "Lock", exact: true }).click();
  await page.getByLabel("Journal password").fill("kakusei-demo");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByRole("alert")).toHaveText("That isn't the journal password.");
  await unlock(page, "purple elephant kite");
});

test("it locks itself: Ctrl+L, idle minutes, the PC sleeping, and Kakusei being hidden", async ({ page }) => {
  await page.clock.install();
  await open(page, "?journal=open");
  await expect(page.getByRole("tab", { name: "Write" })).toBeVisible();

  // The shortcut is wired up just after the journal shows: on a busy machine the first press can come first.
  await expect(async () => {
    await page.keyboard.press("Control+l");
    await expect(locked(page)).toBeVisible({ timeout: 500 });
  }).toPass();
  await unlock(page);

  // 5 minutes without touching it, a minute at a time.
  for (let m = 0; m < 6; m++) await page.clock.fastForward(60_000);
  await expect(locked(page)).toBeVisible();
  await expect(page.locator(".lock-why")).toHaveText("It locked itself after 5 minutes without use.");
  await unlock(page);

  // The PC slept: time jumps.
  await page.clock.fastForward(3 * 60_000);
  await expect(locked(page)).toBeVisible();
  await expect(page.locator(".lock-why")).toHaveText("It locked because the PC went to sleep.");
  await unlock(page);

  // Hidden (minimized, another window on top).
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(locked(page)).toBeVisible();
  await expect(page.locator(".lock-why")).toHaveText("It locked when Kakusei was hidden.");
});

test("start over: erasing needs ERASE typed, then a new journal can be made", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Start over…" }).click();
  const erase = page.getByRole("dialog").getByRole("button", { name: "Erase the journal" });
  await expect(erase).toBeDisabled();
  await page.getByLabel("Type ERASE to confirm").fill("erase");
  await erase.click();
  await expect(toast(page)).toContainText("The journal went to the Recycle Bin, still encrypted.");
  await expect(page.getByRole("heading", { name: "Make your journal" })).toBeVisible();
});

test("the open page's sidebar link stays in sight", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 640 });
  await open(page);
  await expect(page.getByRole("navigation").getByRole("button", { name: "Journal", exact: true })).toBeInViewport();
});
