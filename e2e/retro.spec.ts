// Retro games against the browser preview's sample PC: a games folder of
// homebrew and a Pokémon Emerald save, mGBA and RetroArch (with Game Boy, GBA
// and SNES cores but no NES core) installed, and GB Studio not installed.
// Nothing starts in the preview. Cheats and save changes need the admin
// password, which the preview only has once Family controls are on.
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
  await expect(emus.getByLabel("RetroArch")).toContainText("Game Boy, Game Boy Color, Game Boy Advance, Super NES");
  await shot(page, info, "retro empty");

  await games.getByRole("button", { name: "Choose games folder" }).click();
  await expect(games.locator(".ps-verdict")).toHaveText("6 of 8 games ready to play");
  await expect(games.locator(".retro-folder code")).toHaveText("D:\\Games\\Retro");
  await expect(system(page, "Game Boy").locator(".tag")).toHaveText("Plays with mGBA");
  await expect(system(page, "Game Boy").locator(".retro-games strong")).toHaveText(["My First Game", "uCity"]);
  await expect(system(page, "NES").locator(".tag")).toHaveText("No emulator yet");
  await expect(system(page, "NES")).toContainText("Core Downloader → Nintendo - NES / Famicom (Mesen)");
  await expect(page.getByRole("button", { name: "Play Micro Mages" })).toBeDisabled();
  await expect(system(page, "NES")).toContainText("40 KB");
  await expect(games).toContainText("Kakusei couldn't tell which system this is for: backup.7z.");
  await shot(page, info, "retro folder chosen");

  // Play opens Kakusei's window when it has a core; the emulator is one click away.
  await page.getByRole("button", { name: "Play Tobu Tobu Girl Deluxe", exact: true }).click();
  await expect(page.locator(".toast")).toHaveText(
    "In the browser preview nothing starts. The desktop app starts Tobu Tobu Girl Deluxe in Kakusei's window.",
  );
  await page.getByRole("button", { name: "Play Tobu Tobu Girl Deluxe in mGBA" }).click();
  await expect(page.locator(".toast")).toHaveText(
    "In the browser preview nothing starts. The desktop app starts Tobu Tobu Girl Deluxe in mGBA.",
  );
  // No NES core: no Play and no Cheats, and the page says how to get one.
  await expect(page.getByRole("button", { name: "Cheats for Micro Mages" })).toHaveCount(0);
  await expect(system(page, "NES")).toContainText("Kakusei's window can play these too, with cheats and mods, once it has a NES core");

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

// ---------------------------------------------------------------- v0.8

async function chooseFolder(page: Page) {
  await nav(page, "Retro games");
  await section(page, "Your games").getByRole("button", { name: "Choose games folder" }).click();
  await expect(section(page, "Your games").locator(".ps-verdict")).toHaveText("6 of 8 games ready to play");
}

/** Turns Family controls on in the preview, which sets the admin password
 * (and leaves it unlocked), then locks it so the test unlocks where it needs to. */
async function setAdminPassword(page: Page, password: string) {
  await nav(page, "Family");
  const pw = page.locator(".pw-grid input[type=password]");
  await pw.nth(0).fill(password);
  await pw.nth(1).fill(password);
  await page.getByRole("button", { name: "Turn on Family controls" }).click();
  await expect(page.locator(".toast")).toContainText("Family controls are on");
  await lockAdmin(page);
}

/** Locks the admin password with the sidebar's Lock. */
async function lockAdmin(page: Page) {
  const pill = page.locator(".side-admin");
  await expect(pill).toContainText("Admin unlocked");
  await pill.getByRole("button", { name: "Lock" }).click();
  await expect(pill).toHaveCount(0);
}

const dialog = (page: Page) => page.getByRole("dialog");

async function unlock(page: Page, password: string) {
  await dialog(page).getByLabel("Admin password").fill(password);
  await dialog(page).getByRole("button", { name: "Unlock" }).click();
}

test("Kakusei's window: keys, cores, and the lock", async ({ page }, info) => {
  await nav(page, "Retro games");
  const win = section(page, "Kakusei's window");
  await expect(win).toContainText("or the libretro cores RetroArch already downloaded (Kakusei doesn't download any)");
  await expect(win.locator(".retro-keys tr").filter({ hasText: "before that" })).toContainText("F7");
  await expect(win.locator(".retro-keys tr").filter({ hasText: "Quick save / load" })).toContainText("F5 / F8");
  await expect(win).toContainText("There isn't one yet.");
  await win.getByRole("button", { name: "Add a core file…" }).click();
  await expect(page.locator(".toast")).toContainText("a libretro core file (like mgba_libretro.dll)");
  await win.getByRole("button", { name: "Turn on Family controls" }).click();
  await expect(page.getByRole("heading", { name: "Family controls", exact: true })).toBeVisible();
  await shot(page, info, "retro window section");
});

test("cheats are locked with the admin password", async ({ page }, info) => {
  await chooseFolder(page);
  const goodboy = page.getByRole("button", { name: "Cheats for Goodboy Galaxy (Demo)" });
  await expect(goodboy).toHaveText("Cheats (2)");
  await expect(page.locator(".retro-games li").filter({ hasText: "Goodboy Galaxy (Demo)" })).toContainText("2 cheats on");

  // No admin password yet: the dialog says how to get one.
  await goodboy.click();
  await expect(dialog(page)).toContainText("there isn't one yet");
  await shot(page, info, "cheats without a password");
  await dialog(page).getByRole("button", { name: "Open Family controls" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await setAdminPassword(page, "letmein22");

  await nav(page, "Retro games");
  await goodboy.click();
  await unlock(page, "wrong one");
  await expect(dialog(page).locator(".form-error")).toHaveText("That's not the admin password.");
  await unlock(page, "letmein22");
  await expect(dialog(page).getByRole("heading")).toHaveText("Cheats for Goodboy Galaxy (Demo)");
  await expect(dialog(page).getByLabel("Cheat name")).toHaveCount(3);
  await expect(dialog(page)).toContainText("Cheats only work in Kakusei's window");

  // A bad code is refused with what's wrong, and nothing is saved.
  await dialog(page).getByRole("button", { name: "Add a cheat" }).click();
  const added = dialog(page).getByRole("listitem", { name: "Cheat 4" });
  await added.getByLabel("Cheat name").fill("All badges");
  await added.getByLabel("Code").fill("1234");
  await dialog(page).getByRole("button", { name: "Save cheats" }).click();
  await expect(dialog(page).locator(".form-error")).toHaveText(
    '"1234" isn\'t a Game Boy Advance code. GameShark and Action Replay codes are 8 + 8 characters, CodeBreaker codes 8 + 4.',
  );
  await shot(page, info, "cheats bad code");
  await added.getByLabel("Code").fill("82000abc 0063");
  await dialog(page).getByRole("button", { name: "Save cheats" }).click();
  await expect(page.locator(".toast")).toHaveText(
    "Saved 4 cheats for Goodboy Galaxy (Demo) (3 on). They work when you play it in Kakusei's window.",
  );
  await expect(goodboy).toHaveText("Cheats (3)");

  // Still unlocked on this page: the list opens straight away, cleaned up.
  await goodboy.click();
  await expect(dialog(page).getByRole("listitem", { name: "Cheat 4" }).getByLabel("Code")).toHaveValue("82000ABC 0063");
  await dialog(page).getByRole("button", { name: "Cancel" }).click();

  // One unlock for the whole app: still unlocked after another page, until
  // the sidebar's Lock.
  await nav(page, "Scan");
  await expect(page.locator(".side-admin")).toContainText("Admin unlocked");
  await nav(page, "Retro games");
  await goodboy.click();
  await expect(dialog(page).getByRole("heading")).toHaveText("Cheats for Goodboy Galaxy (Demo)");
  await dialog(page).getByRole("button", { name: "Cancel" }).click();
  await lockAdmin(page);
  await expect(page.locator(".toast")).toHaveText("Locked. The admin password is needed again for cheats, mods, the save editor and Family controls.");
  await goodboy.click();
  await expect(dialog(page).getByLabel("Admin password")).toBeVisible();
  await expect(dialog(page).getByRole("button", { name: "Forgot the admin password?" })).toBeVisible();
});

test("mods: patch files, locked with the admin password, and the window-only rule", async ({ page }, info) => {
  await chooseFolder(page);
  const goodboy = page.getByRole("button", { name: "Mods for Goodboy Galaxy (Demo)" });
  await expect(goodboy).toHaveText("Mods (1)");
  await expect(page.locator(".retro-games li").filter({ hasText: "Goodboy Galaxy (Demo)" })).toContainText("2 cheats on · 1 patch on");
  await expect(page.getByRole("button", { name: "Play Goodboy Galaxy (Demo) in mGBA" })).toBeVisible();

  // Family controls with the rule on: games Kakusei's window plays stay in it.
  await nav(page, "Family");
  const pw = page.locator(".pw-grid input[type=password]");
  await pw.nth(0).fill("letmein22");
  await pw.nth(1).fill("letmein22");
  await page.getByRole("switch", { name: /^Retro games only in Kakusei's window/ }).check();
  await shot(page, info, "family rule for retro games");
  await page.getByRole("button", { name: "Turn on Family controls" }).click();
  await expect(page.locator(".toast")).toContainText("Family controls are on");
  await expect(page.getByRole("switch", { name: /^Retro games only in Kakusei's window/ })).toBeChecked();
  await lockAdmin(page);

  await nav(page, "Retro games");
  await expect(page.getByRole("button", { name: "Play Goodboy Galaxy (Demo) in mGBA" })).toHaveCount(0);
  await expect(section(page, "Kakusei's window")).toContainText("Family controls keep these games in Kakusei's window");

  await goodboy.click();
  await expect(dialog(page).getByRole("heading")).toHaveText("Mods for Goodboy Galaxy (Demo)");
  await unlock(page, "letmein22");
  const patch = (name: string) => dialog(page).getByRole("listitem", { name });
  await expect(patch("Brighter colors")).toContainText("IPS · 3 KB · IPS files don't say which game they're for");
  await expect(dialog(page).locator("code")).toHaveText("Goodboy Galaxy (Demo) [Brighter colors].sav");

  // Add one (the preview "picks" a made-up file), move it up, turn the other off, remove it.
  await dialog(page).getByRole("button", { name: "Add a patch file…" }).click();
  await expect(page.locator(".toast")).toHaveText(
    "Added Hard mode v1.2 to Goodboy Galaxy (Demo). It's on: it changes the game the next time it opens in Kakusei's window.",
  );
  await expect(patch("Hard mode v1.2")).toContainText("BPS · 48 KB · made for this game (checked)");
  await expect(dialog(page).locator("code")).toHaveText("Goodboy Galaxy (Demo) [Brighter colors + Hard mode v1.2].sav");
  await expect(goodboy).toHaveText("Mods (2)");
  await shot(page, info, "mods two patches");
  await dialog(page).getByRole("button", { name: "Move Hard mode v1.2 up" }).click();
  await expect(dialog(page).locator(".patch-list strong")).toHaveText(["Hard mode v1.2", "Brighter colors"]);
  await expect(dialog(page).getByRole("button", { name: "Move Hard mode v1.2 up" })).toBeDisabled();
  await patch("Brighter colors").getByRole("checkbox").uncheck();
  await expect(dialog(page).locator("code")).toHaveText("Goodboy Galaxy (Demo) [Hard mode v1.2].sav");
  await expect(goodboy).toHaveText("Mods (1)");
  await dialog(page).getByRole("button", { name: "Remove Brighter colors" }).click();
  await expect(page.locator(".toast")).toHaveText(
    "Removed Brighter colors from Goodboy Galaxy (Demo). Your own copy of the patch file is still where it was.",
  );
  await expect(dialog(page).locator(".patch-list strong")).toHaveText(["Hard mode v1.2"]);
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await expect(page.locator(".retro-games li").filter({ hasText: "Goodboy Galaxy (Demo)" })).toContainText("1 patch on");

  // A Pokémon game: the save editor keeps to the save without patches.
  await page.getByRole("button", { name: "Mods for Pokemon Emerald" }).click();
  await expect(dialog(page)).toContainText("No patches yet.");
  await dialog(page).getByRole("button", { name: "Add a patch file…" }).click();
  await expect(patch("New sprites")).toContainText("UPS · 206 KB · made for this game (checked)");
  await expect(dialog(page)).toContainText("Pokemon Emerald [New sprites].sav next to it");
  await expect(dialog(page)).toContainText("The Party editor changes the save of the game without patches.");
  await shot(page, info, "mods on a Pokemon game");
});

test("Pokémon party: read it, change it with the password, undo in Changes", async ({ page }, info) => {
  await setAdminPassword(page, "letmein22");
  await chooseFolder(page);
  await page.getByRole("button", { name: "Pokémon party in Pokemon Emerald" }).click();
  await expect(dialog(page).getByRole("heading")).toHaveText("Pokémon Emerald: your party");
  await expect(dialog(page)).toContainText("Trainer MAY · ID 24369 · 4 of 6 in the party");
  const swampert = dialog(page).getByRole("listitem", { name: "SWAMPERT" });
  await expect(swampert).toContainText("Lv. 38 · ♂ · Adamant · holds Leftovers");
  await expect(swampert.locator(".mon-stats td")).toHaveText(["134", "114", "81", "55", "73", "85"]);
  await expect(dialog(page).getByRole("listitem", { name: "Cumulus" })).toContainText("Altaria · Lv. 35 · ♂ · Brave · Luxury Ball");
  await shot(page, info, "pokemon party");

  // Changing it asks for the admin password first.
  await swampert.getByRole("button", { name: "Edit SWAMPERT" }).click();
  await unlock(page, "letmein22");
  const form = dialog(page).getByRole("form", { name: "Edit SWAMPERT" });
  await expect(form.getByLabel("Level")).toHaveValue("38");
  await form.getByLabel("Level").fill("50");
  await form.getByLabel("Nature").selectOption({ label: "Jolly" });
  await form.getByLabel("Attack EV").fill("252");
  await expect(form.getByLabel("Poké Ball")).toHaveValue("4");
  await form.getByLabel("Poké Ball").selectOption({ label: "Master Ball" });
  await expect(form).toContainText("EVs: 332 of 510");
  await shot(page, info, "pokemon edit");
  await form.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator(".toast")).toHaveText("Changed SWAMPERT. Undo it in Changes.");
  // Stats worked out the way the game does: level 50, Jolly (+Speed −Sp. Atk).
  await expect(swampert).toContainText("Lv. 50 · ♂ · Jolly · holds Leftovers · Master Ball");
  await expect(swampert.locator(".mon-stats td")).toHaveText(["173", "162", "105", "79", "96", "111"]);

  // Too many EVs can't be saved.
  await dialog(page).getByRole("button", { name: "Edit Sparky" }).click();
  const sparky = dialog(page).getByRole("form", { name: "Edit Sparky" });
  await sparky.getByLabel("Speed EV").fill("255");
  await sparky.getByLabel("Sp. Atk EV").fill("255");
  await expect(sparky.locator(".form-error")).toContainText("of 510");
  await expect(sparky.getByRole("button", { name: "Save changes" })).toBeDisabled();
  await sparky.getByRole("button", { name: "Back" }).click();

  await dialog(page).getByRole("button", { name: "Add a Pokémon" }).click();
  const add = dialog(page).getByRole("form", { name: "Add a Pokémon" });
  await add.getByLabel("Pokémon", { exact: true }).selectOption({ label: "#151 Mew" });
  await add.getByLabel("Level").fill("30");
  await add.getByRole("button", { name: "Add to party" }).click();
  await expect(page.locator(".toast")).toHaveText("Added Mew to the party. Undo it in Changes.");
  await expect(dialog(page)).toContainText("5 of 6 in the party");
  await dialog(page).getByRole("button", { name: "Done" }).click();

  await nav(page, "Changes");
  const list = page.locator(".change-list li");
  await expect(list.nth(0)).toContainText("Added Mew to the party in Pokémon Emerald");
  await expect(list.nth(1)).toContainText("Changed SWAMPERT in Pokémon Emerald");
  await expect(list.nth(1)).toContainText("Level 38 → 50, EVs, in a Master Ball, Jolly nature.");
  // The older change can't be undone while a newer one sits on top of it.
  await list.nth(1).getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".toast")).toContainText("The save has changed since");
  await list.nth(0).getByRole("button", { name: "Undo" }).click();
  await list.nth(1).getByRole("button", { name: "Undo" }).click();
  await shot(page, info, "pokemon undone");

  await nav(page, "Retro games");
  await page.getByRole("button", { name: "Pokémon party in Pokemon Emerald" }).click();
  await expect(dialog(page)).toContainText("4 of 6 in the party");
  await expect(dialog(page).getByRole("listitem", { name: "SWAMPERT" })).toContainText("Lv. 38 · ♂ · Adamant · holds Leftovers · Poké Ball");
});

test("creatures: the user's own creatures in a Pokémon game, locked with the admin password", async ({ page }, info) => {
  await chooseFolder(page);
  const emerald = page.locator(".retro-games li").filter({ hasText: "Pokemon Emerald" });
  const button = page.getByRole("button", { name: "Creatures for Pokemon Emerald" });
  await expect(button).toHaveText("Creatures (1)");
  await expect(emerald).toContainText("1 creature on");
  // Only Emerald, FireRed and LeafGreen get the button.
  await expect(page.getByRole("button", { name: "Creatures for Goodboy Galaxy (Demo)" })).toHaveCount(0);

  await setAdminPassword(page, "letmein22");
  await nav(page, "Retro games");
  await button.click();
  await expect(dialog(page).getByRole("heading")).toHaveText("Creatures for Pokemon Emerald");
  await unlock(page, "letmein22");
  const creature = (name: string) => dialog(page).getByRole("listitem", { name });
  await expect(creature("Pyrokit")).toContainText("Takes the place of Zigzagoon · Fire/Normal · base stat total 370");
  await expect(creature("Pyrokit")).toContainText("Blaze or Run Away · 10 moves");
  await expect(creature("Pyrokit").getByRole("img", { name: "Pyrokit, back (the front, flipped)" })).toBeVisible();
  await expect(dialog(page)).toContainText("Kakusei ships no Pokémon pictures and downloads none.");
  await shot(page, info, "creatures list");

  // Make one: start from the Pokémon it takes the place of, pick a picture, save.
  await dialog(page).getByRole("button", { name: "Make a creature…" }).click();
  await expect(dialog(page).getByRole("heading")).toHaveText("Make a creature");
  const form = dialog(page).getByRole("form", { name: "Make a creature" });
  const save = form.getByRole("button", { name: "Save creature" });
  await form.getByLabel("Name").fill("Embercub");
  await expect(form.getByLabel("Takes the place of").locator("option", { hasText: "Zigzagoon (taken)" })).toHaveAttribute("disabled", "");
  await form.getByLabel("Takes the place of").selectOption({ label: "Poochyena" });
  await form.getByRole("button", { name: "Start from Poochyena" }).click();
  await expect(form.getByLabel("Base Attack")).toHaveValue("55");
  await expect(form.locator("legend", { hasText: "Base stats" })).toContainText("total 220");
  await expect(form.locator(".creature-moves li")).toHaveCount(12);
  await form.getByLabel("Type", { exact: true }).selectOption({ label: "Dark" });
  await expect(save).toBeDisabled(); // no picture yet
  await form.getByRole("button", { name: "Pick the front…" }).click();
  await expect(form.getByRole("img", { name: "Embercub, front" })).toBeVisible();
  await form.getByLabel("Base Attack").fill("80");
  await expect(form.locator("legend", { hasText: "Base stats" })).toContainText("total 245");
  await shot(page, info, "creature form");
  await save.click();
  await expect(page.locator(".toast")).toHaveText(
    "Saved Embercub. It takes the place of Poochyena the next time Pokemon Emerald opens in Kakusei's window.",
  );
  await expect(creature("Embercub")).toContainText("Takes the place of Poochyena · Dark · base stat total 245");
  await expect(button).toHaveText("Creatures (2)");

  // Two creatures can't take the same Pokémon's place.
  await dialog(page).getByRole("button", { name: "Edit Embercub" }).click();
  await expect(dialog(page).getByLabel("Takes the place of").locator("option", { hasText: "Zigzagoon (taken)" })).toHaveAttribute("disabled", "");
  await dialog(page).getByRole("button", { name: "Back", exact: true }).click();

  // Off brings the Pokémon back; removing takes it off the list.
  await creature("Pyrokit").getByRole("checkbox").uncheck();
  await expect(page.locator(".toast")).toHaveText("Pyrokit is off: Zigzagoon is back the next time Pokemon Emerald opens.");
  await expect(button).toHaveText("Creatures (1)");
  await dialog(page).getByRole("button", { name: "Remove Embercub" }).click();
  await expect(page.locator(".toast")).toHaveText("Removed Embercub from Pokemon Emerald. Poochyena is back the next time it opens.");
  await expect(dialog(page).locator(".creature-list strong")).toHaveText(["Pyrokit"]);
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await expect(button).toHaveText("Creatures");
  await expect(emerald).not.toContainText("creature on");
});

test("legal: the Legal window and the trademark line", async ({ page }, info) => {
  await page.getByRole("button", { name: "Legal", exact: true }).click();
  await expect(dialog(page).getByRole("heading", { name: "Legal" })).toBeVisible();
  await expect(dialog(page)).toContainText("free software under the MIT License");
  await expect(dialog(page)).toContainText("as is, without warranty");
  await expect(dialog(page)).toContainText("isn't made, sponsored or endorsed by Microsoft, Apple, Sony Interactive Entertainment, Nintendo, The Pokémon Company");
  await expect(dialog(page)).toContainText("Kakusei includes no games, BIOS files, patches");
  await expect(dialog(page)).toContainText("Kakusei includes mGBA's libretro core (0.10.5), built unchanged from mGBA's official source.");
  await shot(page, info, "legal window");
  // The preview opens no links: it says what the app would do.
  await dialog(page).getByRole("button", { name: "Third-party licenses" }).click();
  await expect(page.locator(".toast")).toHaveText("The preview can't open links. In the app this opens the notices on GitHub.");
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await expect(dialog(page)).toHaveCount(0);

  await nav(page, "Retro games");
  await expect(page.locator(".trademark-note")).toContainText("Pokémon of Nintendo, Creatures Inc. and GAME FREAK inc.");
  await expect(page.locator(".trademark-note")).toContainText("Kakusei is independent: not made, sponsored or endorsed by them.");
});

// ---------------------------------------------------------------- v0.10

test("built-in emulator: off until an admin turns it on, and undo turns it off", async ({ page }, info) => {
  await chooseFolder(page);
  const row = section(page, "Kakusei's window").getByLabel("Built-in emulator");
  await expect(row.locator(".tag")).toHaveText("Off");
  await expect(row).toContainText("mGBA 0.10.5, for Game Boy, Game Boy Color, Game Boy Advance games. It's off until an admin turns it on.");

  // No admin password yet: the dialog says how to get one, and can't turn it on.
  await row.getByRole("button", { name: "Turn on…" }).click();
  await expect(dialog(page)).toContainText("there isn't one yet");
  await expect(dialog(page).getByRole("button", { name: "Turn on", exact: true })).toBeDisabled();
  await dialog(page).getByRole("button", { name: "Cancel" }).click();

  await setAdminPassword(page, "letmein1");
  await nav(page, "Retro games");
  await row.getByRole("button", { name: "Turn on…" }).click();
  await expect(dialog(page)).toContainText("Kakusei has mGBA 0.10.5 built in.");
  await expect(dialog(page)).toContainText("Kakusei still never downloads games");
  const turnOn = dialog(page).getByRole("button", { name: "Turn on", exact: true });
  await dialog(page).getByLabel("Admin password").fill("wrong-one");
  await expect(turnOn).toBeDisabled(); // the games aren't confirmed as their own yet
  await dialog(page).getByRole("checkbox").check();
  await shot(page, info, "builtin turn on dialog");
  await turnOn.click();
  await expect(dialog(page).locator(".notice.error")).toContainText("password");
  await dialog(page).getByLabel("Admin password").fill("letmein1");
  await turnOn.click();
  await expect(page.locator(".toast")).toHaveText("Turned on the built-in emulator. Undo it in Changes.");
  await expect(row.locator(".tag")).toHaveText("On");
  await expect(row).toContainText("An admin turned it on just now.");
  await shot(page, info, "builtin on");

  await nav(page, "Changes");
  const list = page.locator(".change-list li");
  await expect(list.nth(0)).toContainText("Turned on the built-in emulator");
  await expect(list.nth(0)).toContainText("An admin confirmed the games played are their own or free homebrew.");
  await list.nth(0).getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".toast")).toHaveText("Undone: Turned on the built-in emulator.");
  await nav(page, "Retro games");
  await expect(row.locator(".tag")).toHaveText("Off");

  // Typing the password in that dialog unlocked it for the whole app, so
  // turning it on again doesn't ask. Turning it off needs the password too
  // (unlocked by then), and can't be undone.
  await row.getByRole("button", { name: "Turn on…" }).click();
  await expect(dialog(page)).toContainText("The admin password is unlocked.");
  await expect(dialog(page).getByLabel("Admin password")).toHaveCount(0);
  await dialog(page).getByRole("checkbox").check();
  await dialog(page).getByRole("button", { name: "Turn on", exact: true }).click();
  await row.getByRole("button", { name: "Turn off…" }).click();
  await expect(dialog(page)).toContainText("The admin password is unlocked.");
  await expect(dialog(page)).toContainText("Only an admin can turn it on again.");
  await dialog(page).getByRole("button", { name: "Turn off", exact: true }).click();
  await expect(page.locator(".toast")).toHaveText("Turned off the built-in emulator.");
  await expect(row.locator(".tag")).toHaveText("Off");
  await nav(page, "Changes");
  await expect(list.nth(0)).toContainText("Turned off the built-in emulator");
  await expect(list.nth(0).getByRole("button", { name: "Undo" })).toHaveCount(0);
});

test("save backups: see them, back up, put one back and undo it", async ({ page }, info) => {
  await chooseFolder(page);
  const emerald = page.locator(".retro-games li").filter({ hasText: "Pokemon Emerald" });
  await expect(emerald).toContainText("12 save backups");
  await page.getByRole("button", { name: "Save backups for Pokemon Emerald" }).click();
  const saves = dialog(page);
  await expect(saves.getByRole("heading", { name: "Save backups: Pokemon Emerald" })).toBeVisible();
  const items = saves.locator(".backup-list li");
  await expect(items).toHaveCount(12);
  await expect(saves).toContainText("Pokemon Emerald.sav");
  await expect(items.nth(0)).toContainText("2 h ago");
  await expect(items.nth(0)).toContainText("After playing · 128 KB · Same as the save now");
  await expect(items.nth(0).getByRole("button", { name: /^Put back/ })).toBeDisabled();
  await expect(items.nth(4)).toContainText("Before the save editor changed it");
  await shot(page, info, "save backups");

  await saves.getByRole("button", { name: "Back up now" }).click();
  await expect(page.locator(".toast")).toHaveText("Already backed up: the newest copy is the same as the save.");

  // Put back the copy from before the save editor changed it.
  await items.nth(4).getByRole("button", { name: /^Put back/ }).click();
  await expect(page.locator(".toast")).toHaveText("Put back the backup from 1 d ago. Undo it in Changes.");
  // The save it replaced is the newest copy already, so no new copy is needed.
  await expect(items).toHaveCount(12);
  await expect(items.nth(4)).toContainText("Same as the save now");
  await expect(items.nth(0)).not.toContainText("Same as the save now");
  // Putting back the newest copy now keeps the save it replaces first.
  await items.nth(0).getByRole("button", { name: /^Put back/ }).click();
  await expect(items).toHaveCount(13);
  await expect(items.nth(0)).toContainText("Before a backup was put back");
  await expect(items.nth(1)).toContainText("Same as the save now");
  await shot(page, info, "save backups after put back");
  await saves.getByRole("button", { name: "Close" }).click();
  await expect(emerald).toContainText("13 save backups");

  await nav(page, "Changes");
  const list = page.locator(".change-list li");
  await expect(list.nth(0)).toContainText("Put back a backup of the Pokemon Emerald save");
  await expect(list.nth(0)).toContainText("The copy kept after playing. The save it replaced was kept too");
  await expect(list.nth(1)).toContainText("The copy kept before the save editor changed it.");
  // Undo the newest first; the older one refuses while the newer sits on top.
  await list.nth(1).getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".toast")).toContainText("The save has changed since");
  await list.nth(0).getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".toast")).toHaveText("Undone: Put back a backup of the Pokemon Emerald save.");
  await nav(page, "Retro games");
  await page.getByRole("button", { name: "Save backups for Pokemon Emerald" }).click();
  await expect(items.nth(0)).toContainText("Same as the save now"); // the copy kept before it was put back

  // A patched game saves apart: its save is listed with the patches.
  await saves.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Save backups for Goodboy Galaxy (Demo)" }).click();
  await expect(saves.getByLabel("With Brighter colors")).toContainText("Goodboy Galaxy (Demo) [Brighter colors].sav");
  await expect(saves).toContainText("No backups yet.");
  await saves.getByRole("button", { name: "Back up now" }).click();
  await expect(page.locator(".toast")).toHaveText("Backed up the save.");
  await expect(saves.locator(".backup-list li")).toHaveCount(1);
  await saves.getByRole("button", { name: "Close" }).click();

  await section(page, "Your games").getByRole("button", { name: "Back up all saves" }).click();
  await expect(page.locator(".toast")).toHaveText("All 3 saves were already backed up.");
});
