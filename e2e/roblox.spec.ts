// The Roblox page against the browser preview's sample game ("Sky Rush Obby").
// Each test walks one flow, checks that names, IDs, counts and times match the
// action just taken, and attaches a screenshot of every state it checks.
import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";

const GAME = "Sky Rush Obby";

let consoleErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  consoleErrors = [];
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
  page.on("pageerror", (e) => consoleErrors.push(e.message));
  await page.goto("/");
  await page.addStyleTag({ content: ".preview-banner { display: none }" });
  await nav(page, "My game");
  await expect(page.getByRole("heading", { name: "Live servers" })).toBeVisible();
});

test.afterEach(() => {
  expect(consoleErrors, "no errors in the console").toEqual([]);
});

const nav = (page: Page, name: string) => page.getByRole("navigation").getByRole("button", { name, exact: true }).click();
const tab = (page: Page, name: string) => page.getByRole("tab", { name }).click();
const toast = (page: Page) => page.locator(".toast");
const dialog = (page: Page) => page.getByRole("dialog");
const changeRow = (page: Page, title: string) => page.locator(".change-list li").filter({ hasText: title });

// What a person sees: the window, scrolled to `focus` (or the top). A full-page
// capture would draw the sticky sidebar, dialogs' backdrops and toasts in places
// they never are on screen.
async function shot(page: Page, info: TestInfo, state: string, focus?: Locator) {
  if (focus) await focus.scrollIntoViewIfNeeded();
  else await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(250); // let fades finish
  const path = info.outputPath(`${state.replace(/[^a-z0-9]+/gi, "-")}.png`);
  await page.screenshot({ path });
  await info.attach(state, { path, contentType: "image/png" });
}

async function findPlayer(page: Page, query: string) {
  await page.getByLabel("Find a player").fill(query);
  await page.getByRole("button", { name: "Find player" }).click();
  return page.locator(".player-card");
}

const banRows = (page: Page, name: string) => page.locator(".data-table tbody tr").filter({ hasText: `@${name}` });

test("banning a player names that player everywhere", async ({ page }, info) => {
  // Bug once fixed: banning builderman said "@sky_runner_7" in the toast and the ban list.
  await tab(page, "Players & bans");
  const card = await findPlayer(page, "builderman");
  await expect(card.locator("h2")).toHaveText("builderman");
  await expect(card).toContainText("Not banned from this game.");
  await shot(page, info, "found, not banned");

  await card.getByRole("button", { name: "Ban…" }).click();
  await expect(dialog(page)).toHaveAccessibleName("Ban @builderman?");
  await page.getByLabel("Reason they see").fill("Exploiting");
  // The kick that goes with the ban can't be taken back, and the dialog says so.
  await expect(dialog(page)).toContainText("You can undo the ban from Changes. The kick can't be undone.");
  await page.getByLabel("Kick them from live servers now (needs the Kakusei library)").uncheck();
  await expect(dialog(page)).toContainText("You can undo this from Changes.");
  await page.getByLabel("Kick them from live servers now (needs the Kakusei library)").check();
  await shot(page, info, "ban dialog", dialog(page));
  await dialog(page).getByRole("button", { name: "Ban", exact: true }).click();

  await expect(toast(page)).toContainText(`Banned @builderman from ${GAME} for 3 days`);
  await expect(banRows(page, "builderman")).toHaveCount(1);
  await expect(banRows(page, "builderman")).toContainText("Exploiting");
  await expect(banRows(page, "builderman")).toContainText("3 days");
  await expect(card).toContainText("Banned for 3 days: Exploiting");
  await expect(page.getByText("sky_runner_7")).toHaveCount(0);
  await shot(page, info, "after ban");

  await nav(page, "Changes");
  await expect(changeRow(page, `Banned @builderman from ${GAME} for 3 days`)).toHaveCount(1);
  await shot(page, info, "changes after ban");
});

test("unbanning keeps the player's name, and undo never replaces a newer ban", async ({ page }, info) => {
  // Bug once fixed: after unbanning by name, the re-search by ID showed "sky_runner_7".
  await tab(page, "Players & bans");
  await expect(banRows(page, "zoomzoom_99")).toHaveCount(1);
  const card = await findPlayer(page, "zoomzoom_99");
  await expect(card.locator("h2")).toHaveText("ZoomZoom");
  await expect(card).toContainText("Banned for good: Exploiting (fly hacks)");
  await card.getByRole("button", { name: "Unban" }).click();

  await expect(toast(page)).toContainText("Unbanned ZoomZoom (@zoomzoom_99)");
  await expect(card).toContainText("Not banned from this game.");
  await expect(card.locator("h2")).toHaveText("ZoomZoom");
  await expect(card).toContainText("@zoomzoom_99 · user ID 2201558903");
  await expect(banRows(page, "zoomzoom_99")).toHaveCount(0);
  await shot(page, info, "after unban");

  // Ban again for 3 days. Undoing the earlier unban now would swap this ban for
  // the old one, so it's refused and stays undoable.
  // Bug once fixed: it did swap them, and the card still showed the 3-day ban.
  await card.getByRole("button", { name: "Ban…" }).click();
  await page.getByLabel("Reason they see").fill("Exploiting again");
  await dialog(page).getByRole("button", { name: "Ban", exact: true }).click();
  await expect(toast(page)).toContainText(`Banned ZoomZoom (@zoomzoom_99) from ${GAME} for 3 days`);

  await nav(page, "Changes");
  const unbanned = changeRow(page, `Unbanned ZoomZoom (@zoomzoom_99) from ${GAME}`);
  const banned = changeRow(page, `Banned ZoomZoom (@zoomzoom_99) from ${GAME} for 3 days`);
  await unbanned.getByRole("button", { name: "Undo" }).click();
  await expect(toast(page)).toContainText("That player's ban changed after this");
  await expect(unbanned.getByRole("button", { name: "Undo" })).toBeVisible();
  await shot(page, info, "undo refused: the ban changed since");

  await nav(page, "My game");
  const row = banRows(page, "zoomzoom_99");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Exploiting again");
  await expect(row).toContainText("3 days");
  await expect(card).toContainText("Banned for 3 days: Exploiting again");
  await shot(page, info, "newer ban kept");

  // Undo the newer ban first, then the unban: the original ban is back.
  await nav(page, "Changes");
  await banned.getByRole("button", { name: "Undo" }).click();
  await expect(toast(page)).toContainText(`Undone: Banned ZoomZoom (@zoomzoom_99) from ${GAME} for 3 days.`);
  await unbanned.getByRole("button", { name: "Undo" }).click();
  await expect(toast(page)).toContainText(`Undone: Unbanned ZoomZoom (@zoomzoom_99) from ${GAME}.`);
  await shot(page, info, "changes after both undos");

  // Coming back shows it without pressing Refresh, on the card and in the list alike.
  await nav(page, "My game");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Exploiting (fly hacks)");
  await expect(row).toContainText("For good");
  await expect(card).toContainText("Banned for good: Exploiting (fly hacks)");
  await shot(page, info, "original ban back");
});

test("player data: seconds-ago saves, the kick asks first, and stale copies don't save", async ({ page }, info) => {
  // Bug once fixed: "saved 0m ago" for a save 40 seconds old.
  await tab(page, "Player data");
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await page.getByRole("button", { name: "Player_2201558901" }).click();

  const warning = page.locator(".notice.warning").filter({ hasText: "live server right now" });
  await expect(warning).toContainText("saved 40 seconds ago");
  await expect(warning).not.toContainText("0m ago");
  const editor = page.getByLabel("Entry value as JSON");
  const read = async () => JSON.parse(await editor.inputValue());
  const lockTime = (await read()).lock.time as number;
  expect(Math.abs(Date.now() / 1000 - 40 - lockTime), "the sample's lock is 40 s old now, not when it was generated").toBeLessThan(30);
  await expect(page.locator(".entry-editor")).toContainText("player 2201558901");
  await shot(page, info, "player in a live server");

  await warning.getByRole("button", { name: "Kick them…" }).click();
  await expect(dialog(page)).toHaveAccessibleName("Kick Player_2201558901 from the game?");
  await shot(page, info, "kick confirmation", dialog(page));
  await dialog(page).getByRole("button", { name: "Cancel" }).click();
  await expect(toast(page)).toHaveCount(0);

  await warning.getByRole("button", { name: "Kick them…" }).click();
  await dialog(page).getByRole("button", { name: "Kick them" }).click();
  await expect(toast(page)).toContainText("Kicked. Wait a few seconds for their server to save, then reload and edit.");

  // Their server saved them as they left, so the copy on screen is out of date:
  // saving it without reloading is refused rather than undoing that save.
  const before = await read();
  await editor.fill(JSON.stringify({ ...before, data: { ...before.data, coins: 9999 } }, null, 2));
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(toast(page)).toContainText("It changed since you opened it");
  await shot(page, info, "save refused: out of date", page.getByRole("button", { name: "Save", exact: true }));

  // Reload: they've left (no lock, no warning), and their server's leaving save is there.
  await page.getByRole("button", { name: "Reload" }).click();
  await expect(warning).toHaveCount(0);
  const fresh = await read();
  expect(fresh.lock, "their server let go of the data").toBeUndefined();
  expect(fresh.meta.saves).toBe(before.meta.saves + 1);
  expect(Math.abs(Date.now() / 1000 - fresh.meta.lastSave)).toBeLessThan(30);
  await shot(page, info, "after kick and reload");

  await editor.fill(JSON.stringify({ ...fresh, data: { ...fresh.data, coins: 9999 } }, null, 2));
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(toast(page)).toContainText("Saved. Undo it from Changes.");
  expect((await read()).data.coins).toBe(9999);
  await expect(warning).toHaveCount(0);
  await shot(page, info, "after save");

  await nav(page, "Changes");
  await expect(changeRow(page, `Kicked @sky_runner_7 from ${GAME}`)).toHaveCount(1);
  const saved = changeRow(page, `Changed PlayerData › Player_2201558901 in ${GAME}`);
  await expect(saved).toHaveCount(1);
  await saved.getByRole("button", { name: "Undo" }).click();
  await expect(toast(page)).toContainText(`Undone: Changed PlayerData › Player_2201558901 in ${GAME}.`);
  await shot(page, info, "changes after undo");

  // Coming back shows the value undo put back, without pressing Reload.
  await nav(page, "My game");
  await expect.poll(async () => (await read()).data.coins).toBe(before.data.coins);
  await shot(page, info, "value back after undo");
});

test("an announcement asks before it goes to every server", async ({ page }, info) => {
  await page.getByPlaceholder("Update in 5 minutes").fill("Double coins weekend starts now!");
  await page.getByRole("button", { name: "Send announcement…" }).click();
  await expect(dialog(page)).toHaveAccessibleName("Send this to every live server?");
  await expect(dialog(page)).toContainText("Double coins weekend starts now!");
  await shot(page, info, "announcement confirmation", dialog(page));
  await dialog(page).getByRole("button", { name: "Cancel" }).click();
  await expect(toast(page)).toHaveCount(0);

  await page.getByRole("button", { name: "Send announcement…" }).click();
  await dialog(page).getByRole("button", { name: "Send it" }).click();
  await expect(toast(page)).toContainText("Sent.");
  await expect(page.getByPlaceholder("Update in 5 minutes")).toHaveValue("");

  await nav(page, "Changes");
  await expect(changeRow(page, `Announced in ${GAME}`)).toContainText("Double coins weekend starts now!");
});

test("unlinking forgets the game and its project; linking again starts clean", async ({ page }, info) => {
  await page.getByRole("button", { name: "Unlink this game" }).click();
  await dialog(page).getByRole("button", { name: "Unlink", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Link your Roblox game" })).toBeVisible();
  await shot(page, info, "unlinked");

  await page.getByLabel("Game link or place ID").fill("https://www.roblox.com/games/13822889100/Sky-Rush-Obby");
  await page.getByRole("button", { name: "Link game" }).click();
  await expect(toast(page)).toContainText(`Linked ${GAME}.`);
  await expect(page.getByRole("heading", { name: "Live servers" })).toBeVisible();

  // The Rojo project was forgotten with the link: choose it again by path.
  await tab(page, "Luau library");
  const folder = page.getByLabel("Rojo project folder");
  await expect(folder).toBeVisible();
  await shot(page, info, "library, no project");
  await folder.fill("C:\\Users\\me\\Projects\\SkyRush");
  await page.getByRole("button", { name: "Use this folder" }).click();
  // The folder shown is the one chosen. Bug once fixed: it showed the sample's C:\Users\alex\….
  const fact = (label: string) => page.locator(".fact").filter({ hasText: label }).first();
  await expect(fact("Project")).toContainText("SkyRush");
  await expect(fact("Server scripts")).toContainText("C:\\Users\\me\\Projects\\SkyRush\\src\\server");
  await expect(fact("Player scripts")).toContainText("C:\\Users\\me\\Projects\\SkyRush\\src\\client");
  await expect(page.getByText("alex\\Projects")).toHaveCount(0);
  await shot(page, info, "library, project chosen");
});
