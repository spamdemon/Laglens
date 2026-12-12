// v0.11 quality of life, against the browser preview's sample PC: one admin
// unlock for the whole app, Recently played and finding a game, keeping a
// save backup for good, messages that can be closed, and opening on the page
// last used.
import { expect, test, type Page, type TestInfo } from "@playwright/test";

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
const section = (page: Page, name: string) => page.locator("section", { has: page.getByRole("heading", { name, exact: true }) });
const dialog = (page: Page) => page.getByRole("dialog");
const toast = (page: Page) => page.locator(".toast");

async function shot(page: Page, info: TestInfo, state: string) {
  await page.waitForTimeout(250);
  const path = info.outputPath(`${state.replace(/[^a-z0-9]+/gi, "-")}.png`);
  await page.screenshot({ path, fullPage: true });
  await info.attach(state, { path, contentType: "image/png" });
}

async function chooseFolder(page: Page) {
  await nav(page, "Retro games");
  await section(page, "Your games").getByRole("button", { name: "Choose games folder" }).click();
  await expect(section(page, "Your games").locator(".ps-verdict")).toHaveText("6 of 8 games ready to play");
}

test("recently played games are one click away, and a game can be found by name", async ({ page }, info) => {
  await chooseFolder(page);
  const recent = page.getByLabel("Recently played");
  await expect(recent.locator("strong")).toHaveText(["Pokemon Emerald", "Tobu Tobu Girl Deluxe", "uCity"]);
  await expect(recent.locator("li").nth(0)).toContainText("2 h ago · Game Boy Advance");
  await expect(recent.locator("li").nth(2)).toContainText("3 d ago · Game Boy");
  await shot(page, info, "recently played");

  // Playing a game puts it first.
  await page.getByRole("button", { name: "Play Goodboy Galaxy (Demo)", exact: true }).click();
  await expect(toast(page)).toHaveText("In the browser preview nothing starts. The desktop app starts Goodboy Galaxy (Demo) in Kakusei's window.");
  await expect(recent.locator("strong")).toHaveText(["Goodboy Galaxy (Demo)", "Pokemon Emerald", "Tobu Tobu Girl Deluxe", "uCity"]);
  await expect(recent.locator("li").nth(0)).toContainText("just now");
  // ...and Play there starts it again.
  await recent.getByRole("button", { name: "Play uCity again" }).click();
  await expect(toast(page)).toHaveText("In the browser preview nothing starts. The desktop app starts uCity in Kakusei's window.");
  await expect(recent.locator("strong").nth(0)).toHaveText("uCity");

  // Finding a game: only matching games and systems stay.
  const find = page.getByLabel("Find a game");
  await expect(find).toHaveAttribute("placeholder", "Find a game (8 here)");
  await find.fill("tobu");
  await expect(page.locator(".retro-system")).toHaveCount(1);
  await expect(page.locator(".retro-system h5")).toHaveText("Game Boy Color · 1 of 2 games");
  await expect(page.locator(".retro-games strong")).toHaveText(["Tobu Tobu Girl Deluxe"]);
  await expect(section(page, "Your games")).not.toContainText("couldn't tell which system");
  await shot(page, info, "find a game");
  await find.fill("zelda");
  await expect(page.locator(".retro-system")).toHaveCount(0);
  await expect(section(page, "Your games")).toContainText('No game here has "zelda" in its name.');
  await find.fill("");
  await expect(page.locator(".retro-system")).toHaveCount(4);
  await expect(section(page, "Your games")).toContainText("couldn't tell which system this is for: backup.7z");
});

test("keep a save backup for good, with a name, and stop keeping it", async ({ page }, info) => {
  await chooseFolder(page);
  await page.getByRole("button", { name: "Save backups for Pokemon Emerald" }).click();
  const saves = dialog(page);
  const items = saves.locator(".backup-list li");
  await expect(items).toHaveCount(12);
  await expect(saves).toContainText("any you choose to keep");

  // The sample keeps one already, by name.
  const elite = items.filter({ hasText: "Before the Elite Four" });
  await expect(elite.locator(".tag")).toHaveText("Kept");
  await expect(elite).toContainText("5 d ago · Backed up by hand");
  await expect(elite.getByRole("button", { name: /^Stop keeping/ })).toHaveText("Don't keep");

  // Keep the newest, named.
  await items.nth(0).getByRole("button", { name: /^Keep the backup/ }).click();
  const name = items.nth(0).getByLabel(/^Name for the backup/);
  await expect(name).toBeFocused();
  await name.fill("Before Rayquaza");
  await shot(page, info, "naming a kept backup");
  await items.nth(0).getByRole("button", { name: "Keep", exact: true }).click();
  await expect(toast(page)).toHaveText('Kept "Before Rayquaza" for good: it won\'t be deleted to make room for newer backups.');
  await expect(items.nth(0).locator("strong")).toContainText("Before Rayquaza");
  await expect(items.nth(0).locator(".tag")).toHaveText("Kept");
  await expect(items.nth(0)).toContainText("2 h ago · After playing");
  await shot(page, info, "kept backups");

  // Cancel leaves one as it was; Keep without a name keeps it unnamed.
  await items.nth(1).getByRole("button", { name: /^Keep the backup/ }).click();
  await items.nth(1).getByRole("button", { name: "Cancel" }).click();
  await expect(items.nth(1).locator(".tag")).toHaveCount(0);
  await items.nth(1).getByRole("button", { name: /^Keep the backup/ }).click();
  await items.nth(1).getByRole("button", { name: "Keep", exact: true }).click();
  await expect(toast(page)).toHaveText("Kept for good: it won't be deleted to make room for newer backups.");
  await expect(items.nth(1).locator(".tag")).toHaveText("Kept");

  // Stop keeping one: it goes back to being an ordinary backup.
  await elite.getByRole("button", { name: /^Stop keeping/ }).click();
  await expect(toast(page)).toHaveText("Not kept any more: like the other backups, it goes once there are 30 newer ones.");
  await expect(items.nth(10).locator(".tag")).toHaveCount(0);
  await expect(items.nth(10).locator("strong")).toHaveText("5 d ago");
  await expect(items).toHaveCount(12);
});

test("one unlock for the whole app, locked from the sidebar", async ({ page }, info) => {
  await expect(page.locator(".side-admin")).toHaveCount(0);
  await nav(page, "Family");
  const pw = page.locator(".pw-grid input[type=password]");
  await pw.nth(0).fill("letmein22");
  await pw.nth(1).fill("letmein22");
  await page.getByRole("button", { name: "Turn on Family controls" }).click();
  await expect(toast(page)).toContainText("Family controls are on");

  // Setting the password unlocks it; Retro games doesn't ask again.
  const pill = page.locator(".side-admin");
  await expect(pill).toContainText("Admin unlocked");
  await chooseFolder(page);
  await page.getByRole("button", { name: "Cheats for Goodboy Galaxy (Demo)" }).click();
  await expect(dialog(page).getByRole("heading")).toHaveText("Cheats for Goodboy Galaxy (Demo)");
  await dialog(page).getByRole("button", { name: "Cancel" }).click();
  await expect(section(page, "Kakusei's window")).toContainText("Unlocked now.");
  await shot(page, info, "admin unlocked");

  // Lock from the sidebar: Family and Retro games both ask again.
  await pill.getByRole("button", { name: "Lock" }).click();
  await expect(pill).toHaveCount(0);
  await expect(section(page, "Kakusei's window")).toContainText("You'll be asked for it.");
  await page.getByRole("button", { name: "Mods for Goodboy Galaxy (Demo)" }).click();
  await expect(dialog(page).getByLabel("Admin password")).toBeVisible();
  await expect(dialog(page)).toContainText("One unlock is enough for all of Kakusei");
  await shot(page, info, "unlock with forgot link");
  // Forgot it: to the Family page, where it's reset.
  await dialog(page).getByRole("button", { name: "Forgot the admin password?" }).click();
  await expect(page.getByRole("heading", { name: "Family controls", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Forgot the admin password?" })).toBeVisible();

  // Unlocking on the Family page unlocks the rest too.
  await page.getByPlaceholder("Admin password").fill("letmein22");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(pill).toContainText("Admin unlocked");
  await nav(page, "Retro games");
  await page.getByRole("button", { name: "Mods for Goodboy Galaxy (Demo)" }).click();
  await expect(dialog(page).getByRole("heading")).toHaveText("Mods for Goodboy Galaxy (Demo)");
});

test("messages can be closed, and the app opens on the page last used", async ({ page }, info) => {
  await chooseFolder(page);
  await page.getByRole("button", { name: "Play uCity", exact: true }).click();
  await expect(toast(page)).toHaveText("In the browser preview nothing starts. The desktop app starts uCity in Kakusei's window.");
  await shot(page, info, "message with close");
  await toast(page).getByRole("button", { name: "Close the message" }).click();
  await expect(toast(page)).toHaveCount(0);

  // Kakusei's window: PlayStation controllers and the volume keys.
  const win = section(page, "Kakusei's window");
  await expect(win).toContainText("Xbox and PlayStation (PS4, PS5) controllers work too, and the window remembers its place, size, full screen and volume.");
  await expect(win.locator(".retro-keys tr").filter({ hasText: "Mute / volume" })).toContainText("M / − and +");

  await page.reload();
  await expect(page.getByRole("heading", { name: "Retro games", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation").getByRole("button", { name: "Retro games", exact: true })).toHaveAttribute("aria-current", "page");
  await nav(page, "PlayStation");
  await expect(page.locator("main")).toContainText("Kakusei's game window (Retro games) reads PS4 and PS5 controllers itself");
  await page.reload();
  await expect(page.getByRole("navigation").getByRole("button", { name: "PlayStation", exact: true })).toHaveAttribute("aria-current", "page");
});
