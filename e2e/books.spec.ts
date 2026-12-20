// v0.16 Books, against the browser preview (src/books/demo.ts and demoPeer.ts):
// the library, chapters and versions, the punctuation and grammar check, live
// co-writing as the sharer and as a guest, and the Journal's check. Each test
// locks in a bug found while building it.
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

async function openBooks(page: Page) {
  await page.goto("/");
  await page.addStyleTag({ content: ".preview-banner { display: none }" });
  await page.getByRole("navigation").getByRole("button", { name: "Books", exact: true }).click();
  await expect(page.getByRole("button", { name: "Open The Lantern Keeper" })).toBeVisible();
}

async function openLantern(page: Page) {
  await openBooks(page);
  await page.getByRole("button", { name: "Open The Lantern Keeper" }).click();
  await expect(editor(page)).toContainText("waiting alot longer");
}

const editor = (page: Page) => page.locator(".book-text.ProseMirror").first();
const saveState = (page: Page) => page.locator(".book-status .save-state");
const toast = (page: Page) => page.locator(".toast");
const wordsToday = async (page: Page) =>
  Number((await page.locator(".books-stats .stat", { hasText: "Words today" }).locator("strong").innerText()).replace(/\D/g, ""));

async function versionCount(page: Page) {
  await page.locator(".chapter-head").getByRole("button", { name: "Versions", exact: true }).click();
  const list = page.getByRole("listbox", { name: "Versions" });
  await expect(list.getByRole("option").first()).toBeVisible();
  const n = await list.getByRole("option").count();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  return n;
}

test("the library: stats, books and Trash, and an open book uses the whole width", async ({ page }) => {
  await openBooks(page);
  await expect(page.locator(".books-stats")).toContainText("Writing streak");
  await expect(page.getByRole("button", { name: "Open Small Hours" })).toBeVisible();
  await page.getByRole("button", { name: "Open The Lantern Keeper" }).click();
  await expect(editor(page)).toBeVisible();
  // The page was held to 920px, squeezing the editor between the chapters and suggestions.
  const width = await page.locator(".book-layout").evaluate((e) => e.getBoundingClientRect().width);
  expect(width).toBeGreaterThan(960);
  // The toolbar fits on one row at 1280 wide (the alignment buttons become a menu), and the side tabs fit.
  const bar = await page.locator(".book-toolbar").evaluate((e) => ({ h: e.getBoundingClientRect().height, s: e.scrollHeight }));
  expect(bar.h).toBeLessThan(60);
  await expect(page.getByLabel("Alignment")).toBeVisible();
  const tabs = await page.locator(".book-side .tab").evaluateAll((els) => els.map((e) => e.scrollWidth <= e.clientWidth + 1));
  expect(tabs).toEqual([true, true, true]);
});

test("opening and switching chapters saves no new version", async ({ page }) => {
  await openLantern(page);
  const before = await versionCount(page);
  // The editor's first sync used to look like a change and save a version each time a chapter opened.
  const chapters = page.getByRole("list", { name: "Chapters" });
  await chapters.locator("li").nth(1).locator(".chapter-pick").click();
  await page.waitForTimeout(400);
  await chapters.locator("li").nth(0).locator(".chapter-pick").click();
  await expect(editor(page)).toContainText("waiting alot longer");
  // The chapter head and the editor once shared a React key, and each switch left an old chapter head behind.
  await expect(page.locator(".chapter-head")).toHaveCount(1);
  await expect(page.locator(".book-editor")).toHaveCount(1);
  await expect(page.getByLabel("Chapter title")).toHaveValue("The Last Ferry");
  await page.waitForTimeout(2000);
  await expect(saveState(page)).toHaveText(/Saved/);
  expect(await versionCount(page)).toBe(before);
});

test("the check: underlines, the popover, and Fix in the list still hits the right words after typing", async ({ page }) => {
  await openLantern(page);
  await expect(page.locator(".chk-spelling").first()).toBeVisible();
  const list = page.getByRole("complementary", { name: "Suggestions" });
  const alot = list.locator(".chk-item", { hasText: "alot" });
  await expect(alot).toBeVisible();

  // Type at the very start, which moves every suggestion along; then Fix at once, before the check runs again.
  await editor(page).locator("p").first().click({ position: { x: 2, y: 4 } });
  await page.keyboard.press("Home");
  await page.keyboard.type("Hello there. ");
  await alot.getByRole("button", { name: "“a lot”" }).click();
  await expect(editor(page)).toContainText("waiting a lot longer");
  await expect(editor(page)).toContainText("Hello there. The last ferry");
  await expect(editor(page)).not.toContainText("alot");

  // The popover on an underline: one click fixes it.
  await page.locator(".chk", { hasText: "could of" }).first().click();
  const pop = page.getByRole("dialog", { name: "Suggestion" });
  await expect(pop).toBeVisible();
  await pop.getByRole("button").first().click();
  await expect(editor(page)).toContainText("could have");
});

test("co-writing as the sharer: a big join code, letting Sam in, and saving while Sam keeps typing", async ({ page }) => {
  await openLantern(page);
  await page.getByRole("button", { name: "Co-write" }).click();
  await page.getByLabel("Your name (others see it)").fill("Robin");
  await page.getByRole("button", { name: "Start sharing" }).click();
  const code = page.getByRole("dialog").locator(".share-code");
  await expect(code).toHaveText("7KQ2M-X9TDP");
  // .modal-body code used to shrink it to body text.
  expect(parseFloat(await code.evaluate((e) => getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(24);
  await page.getByRole("button", { name: "Done" }).click();

  const requests = page.locator(".share-requests");
  await expect(requests).toContainText("Sam", { timeout: 6000 });
  const today = Number((await page.locator(".book-status span", { hasText: "today" }).locator("strong").innerText()).replace(/\D/g, ""));
  await requests.getByRole("button", { name: "Let write" }).click();
  await expect(page.getByRole("button", { name: /Co-writing · 1 joined/ })).toBeVisible();

  // Sam types for about ten seconds without a pause. Saving used to wait for a pause that never came,
  // and then the status said "Not saved yet" the whole time.
  await expect(editor(page)).toContainText("Down on the quay", { timeout: 8000 });
  const todayNow = page.locator(".book-status span", { hasText: "today" }).locator("strong");
  await expect.poll(async () => Number((await todayNow.innerText()).replace(/\D/g, "")), { timeout: 8000 }).toBeGreaterThan(today);
  await expect(editor(page)).not.toContainText("turning them off.");
  await expect(saveState(page)).toHaveText("Saving…");
  // Once Sam stops, it's saved.
  await expect(editor(page)).toContainText("turning them off.", { timeout: 12000 });
  await expect(saveState(page)).toHaveText(/^Saved/, { timeout: 4000 });
  // No lock: that's the Journal's sign for encrypted, and books are plain files.
  expect(await saveState(page).evaluate((e) => getComputedStyle(e, "::before").content)).not.toContain("🔒");
  await expect(page.locator(".collaboration-carets__label", { hasText: "Sam" })).toBeVisible();

  // Closing the book or changing chapter waits until sharing stops.
  await page.getByRole("button", { name: /Co-writing · 1 joined/ }).click();
  await page.getByRole("button", { name: "Stop sharing" }).click();
  await expect(page.getByRole("button", { name: "Co-write", exact: true })).toBeVisible();
});

test("co-writing as a guest: the chapter arrives, and a kept copy is in the library but not in today's words", async ({ page }) => {
  await openBooks(page);
  const today = await wordsToday(page);
  await page.getByRole("button", { name: "Join co-writing" }).click();
  await expect(page.getByRole("radiogroup", { name: "Sharing nearby" })).toBeVisible();
  await page.getByLabel("Join code").fill("7kq2m-x9tdx");
  await page.getByLabel("Your name (they see it)").fill("Robin");
  await page.getByRole("button", { name: "Join", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Joining…" })).toBeVisible();
  // The guest's first hello could arrive before the sharer was ready, and it waited for ever.
  await expect(page.locator(".page-head h1")).toHaveText("Night Bus", { timeout: 8000 });
  await expect(page.locator(".book-text.ProseMirror")).toContainText("Mara", { timeout: 8000 });

  await page.getByRole("button", { name: "Keep a copy" }).click();
  await expect(toast(page)).toContainText("Night Bus");
  await page.getByRole("button", { name: "Leave" }).click();
  // The library used to show the old list until you left and came back.
  await expect(page.getByRole("button", { name: "Open Night Bus" })).toBeVisible();
  expect(await wordsToday(page)).toBe(today);
});

test("the Journal's check: Fix all puts a space after a full stop typed before it", async ({ page }) => {
  await page.goto("/");
  await page.addStyleTag({ content: ".preview-banner { display: none }" });
  await page.getByRole("navigation").getByRole("button", { name: "Journal", exact: true }).click();
  await page.getByLabel("Journal password").fill("kakusei-demo");
  await page.getByRole("button", { name: "Unlock" }).click();
  await page.getByRole("button", { name: "Today's entry", exact: true }).click();
  const entry = page.getByLabel("Entry");
  await entry.fill("today i went to the park  with Mo .we had alot of fun, it was a amazing day");
  await expect(page.locator(".journal-check")).toContainText("suggestions");
  await page.getByRole("button", { name: /^Fix all/ }).click();
  // "Mo .we" used to become "Mo.we".
  await expect(entry).toHaveValue("Today I went to the park with Mo. we had a lot of fun, it was an amazing day");
  // Then the next round: a capital after the full stop, and an end mark.
  await expect(page.locator(".journal-check")).toContainText("2 suggestions");
});
