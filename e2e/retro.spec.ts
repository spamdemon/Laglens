// v0.7 Retro games against the browser preview's sample PC: a games folder
// of homebrew, mGBA and RetroArch (with a Game Boy and a SNES core but no NES
// core) installed, and GB Studio not installed. Nothing starts in the preview.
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
const system = (page: Page, name: string) => page.locator(".retro-system").filter({ has: page.getByRole("heading", { name: new RegExp(`^${name} ·`) }) });

async function shot(page: Page, info: TestInfo, state: string) {
  await page.waitForTimeout(250);
  const path = info.outputPath(`${state.replace(/[^a-z0-9]+/gi, "-")}.png`);
  await page.screenshot({ path, fullPage: true });
  await info.attach(state, { path, contentType: "image/png" });
}

test("choose the games folder, play a game, and see what's missing", async ({ page }, info) => {
  await nav(page, "Retro games");
  const games = section(page, "Your games");
  await expect(games.locator(".ps-verdict")).toHaveText("Choose your games folder");
  await expect(games).toContainText("Kakusei never downloads games.");
  // Emulators are found before any folder is chosen.
  const emus = section(page, "Emulators");
  await expect(emus.getByLabel("mGBA").locator(".pill")).toHaveText("Found");
  await expect(emus.getByLabel("DuckStation").locator(".pill")).toHaveText("Not found");
  await expect(emus.getByLabel("DuckStation")).toContainText("Needs a BIOS from your own PlayStation.");
  await expect(emus.getByLabel("RetroArch")).toContainText("Game Boy, Game Boy Color, Super NES");
  await shot(page, info, "retro empty");

  await games.getByRole("button", { name: "Choose games folder" }).click();
  await expect(games.locator(".ps-verdict")).toHaveText("5 of 7 games ready to play");
  await expect(games.locator(".retro-folder code")).toHaveText("D:\\Games\\Retro");
  await expect(system(page, "Game Boy").locator(".tag")).toHaveText("Plays with mGBA");
  await expect(system(page, "Game Boy").locator(".retro-games strong")).toHaveText(["My First Game", "uCity"]);
  await expect(system(page, "NES").locator(".tag")).toHaveText("No emulator yet");
  await expect(system(page, "NES")).toContainText("Core Downloader → Nintendo - NES / Famicom (Mesen)");
  await expect(page.getByRole("button", { name: "Play Micro Mages" })).toBeDisabled();
  await expect(system(page, "NES")).toContainText("40 KB");
  await expect(games).toContainText("Kakusei couldn't tell which system this is for: backup.7z.");
  await shot(page, info, "retro folder chosen");

  await page.getByRole("button", { name: "Play Tobu Tobu Girl Deluxe" }).click();
  await expect(page.locator(".toast")).toHaveText(
    "In the browser preview nothing starts. The desktop app starts Tobu Tobu Girl Deluxe in mGBA.",
  );

  await games.getByRole("button", { name: "Forget it" }).click();
  await expect(games.locator(".ps-verdict")).toHaveText("Choose your games folder");
  await expect(page.locator(".retro-system")).toHaveCount(0);
});

test("make your own games: GB Studio and homebrew links", async ({ page }, info) => {
  await nav(page, "Retro games");
  const make = section(page, "Make your own games");
  await expect(make.getByRole("button", { name: "Get GB Studio" })).toBeVisible();
  await expect(make).toContainText("Export it as a ROM (a .gb file), put it in your games folder");
  await expect(make.getByRole("button", { name: "Homebrew Hub" })).toBeVisible();
  await expect(make.getByRole("button", { name: "Free GB Studio games on itch.io" })).toBeVisible();
  await section(page, "Emulators").getByRole("button", { name: "Add an emulator…" }).click();
  await expect(page.locator(".toast")).toContainText("In the browser preview there's no file picker.");
  await shot(page, info, "retro make your own");
});
