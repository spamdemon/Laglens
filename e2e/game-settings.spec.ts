// v0.7 Game settings against the browser preview's sample PC: Fortnite with
// VSync on and 75% 3D resolution, Roblox capped at 60 FPS on a 165 Hz screen
// that's set to 60 Hz. Checks the pro-style values and their sources, the
// change and its undo in Changes, and that Roblox's frame rate follows Scan's
// refresh rate fix.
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
const game = (page: Page, name: string) => page.locator("section", { has: page.getByRole("heading", { name, exact: true }) });
const row = (page: Page, gameName: string, setting: string) =>
  game(page, gameName).locator("tbody tr").filter({ has: page.getByRole("rowheader", { name: setting, exact: true }) });
const changeRow = (page: Page, title: string) => page.locator(".change-list li").filter({ hasText: title });

async function shot(page: Page, info: TestInfo, state: string) {
  await page.waitForTimeout(250);
  const path = info.outputPath(`${state.replace(/[^a-z0-9]+/gi, "-")}.png`);
  await page.screenshot({ path, fullPage: true });
  await info.attach(state, { path, contentType: "image/png" });
}

test("Fortnite: change the ticked settings, then undo them in Changes", async ({ page }, info) => {
  await nav(page, "Game settings");
  const fortnite = game(page, "Fortnite");
  await expect(fortnite.locator(".ps-verdict")).toHaveText("6 settings to change in Fortnite");
  await expect(row(page, "Fortnite", "VSync").locator("td").nth(1)).toHaveText("On");
  await expect(row(page, "Fortnite", "VSync")).toContainText("Epic's competitive settings guide");
  await expect(row(page, "Fortnite", "3D resolution").locator("td").nth(1)).toHaveText("75%");
  await expect(row(page, "Fortnite", "Shadows")).toContainText("ProSettings.net pro player survey");
  // Rendering mode can't be set in the file: it's a step in the game.
  const step = fortnite.locator(".check-list li").filter({ has: page.getByText("Rendering mode", { exact: true }) });
  await expect(step.locator(".pill")).toHaveText("Performance");
  await shot(page, info, "game settings loaded");

  await page.getByLabel("Fortnite: Textures").uncheck();
  await page.getByLabel("Fortnite: Motion blur").uncheck();
  await fortnite.getByRole("button", { name: "Change 4 settings" }).click();
  await expect(page.locator(".toast")).toHaveText(
    "Pro-style settings for Fortnite: VSync, View distance, Shadows, 3D resolution. Undo it in Changes.",
  );
  await expect(fortnite.locator(".ps-verdict")).toHaveText("2 settings to change in Fortnite");
  await expect(row(page, "Fortnite", "VSync").locator("td").nth(1)).toHaveText("Off");
  await expect(row(page, "Fortnite", "VSync").locator(".pill")).toHaveText("Done");
  await expect(page.getByLabel("Fortnite: VSync")).toBeDisabled();
  // The two left unticked stay as they were, ticked for next time.
  await expect(row(page, "Fortnite", "Textures").locator("td").nth(1)).toHaveText("High");
  await expect(page.getByLabel("Fortnite: Textures")).toBeChecked();
  await expect(fortnite.getByRole("button", { name: "Change 2 settings" })).toBeEnabled();
  await shot(page, info, "game settings after change");

  await nav(page, "Changes");
  const rec = changeRow(page, "Pro-style settings for Fortnite: VSync, View distance, Shadows, 3D resolution");
  await expect(rec).toContainText("Undo puts the old values back (close Fortnite first)");
  await rec.getByRole("button", { name: "Undo" }).click();
  await expect(rec).toContainText("Undone");

  await nav(page, "Game settings");
  await expect(fortnite.locator(".ps-verdict")).toHaveText("6 settings to change in Fortnite");
  await expect(row(page, "Fortnite", "VSync").locator("td").nth(1)).toHaveText("On");
  await expect(row(page, "Fortnite", "3D resolution").locator("td").nth(1)).toHaveText("75%");
  await shot(page, info, "game settings after undo");
});

test("Roblox's frame rate follows the screen's refresh rate", async ({ page }, info) => {
  await nav(page, "Game settings");
  const roblox = game(page, "Roblox");
  // The screen runs at 60 Hz, so 60 FPS already matches; raise the screen first.
  await expect(roblox.locator(".ps-verdict")).toHaveText("Roblox already matches");
  await expect(row(page, "Roblox", "Maximum Frame Rate")).toContainText(
    "Your screen can run at 165 Hz but is set to 60 Hz. Raise it first",
  );
  await expect(roblox.getByRole("button", { name: /^Change/ })).toHaveCount(0);
  await shot(page, info, "roblox before refresh fix");

  await nav(page, "Scan");
  await page.getByRole("button", { name: "Scan my PC" }).click();
  await page.getByRole("button", { name: "Switch to 165 Hz" }).click();
  await page.getByRole("dialog", { name: "Switch to 165 Hz?" }).getByRole("button", { name: "Switch to 165 Hz" }).click();
  await page.getByRole("dialog", { name: "Keep this refresh rate?" }).getByRole("button", { name: "Keep it" }).click();

  await nav(page, "Game settings");
  await expect(roblox.locator(".ps-verdict")).toHaveText("1 setting to change in Roblox");
  await expect(row(page, "Roblox", "Maximum Frame Rate").locator("td").nth(2)).toContainText("165 FPS");
  await roblox.getByRole("button", { name: "Change 1 setting" }).click();
  await expect(page.locator(".toast")).toHaveText("Pro-style settings for Roblox: Maximum Frame Rate. Undo it in Changes.");
  await expect(roblox.locator(".ps-verdict")).toHaveText("Roblox already matches");
  await expect(row(page, "Roblox", "Maximum Frame Rate").locator("td").nth(1)).toHaveText("165 FPS");
  await shot(page, info, "roblox after change");

  await nav(page, "Changes");
  await changeRow(page, "Pro-style settings for Roblox: Maximum Frame Rate").getByRole("button", { name: "Undo" }).click();
  await nav(page, "Game settings");
  await expect(row(page, "Roblox", "Maximum Frame Rate").locator("td").nth(1)).toHaveText("60 FPS");
  await expect(roblox.locator(".ps-verdict")).toHaveText("1 setting to change in Roblox");
});
