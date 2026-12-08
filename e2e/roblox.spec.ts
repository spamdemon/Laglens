// The Roblox page against the browser preview's sample game ("Sky Rush Obby").
// Each test walks one flow, checks that names, IDs, counts and times match the
// action just taken, and attaches a screenshot of every state it checks.
import { expect, test, type Page, type TestInfo } from "@playwright/test";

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

async function shot(page: Page, info: TestInfo, state: string) {
  await page.waitForTimeout(250); // let fades finish
  await info.attach(state, { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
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
  await shot(page, info, "ban dialog");
  await dialog(page).getByRole("button", { name: "Ban", exact: true }).click();

  await expect(toast(page)).toContainText(`Banned @builderman from ${GAME} for 3 days`);
  await expect(banRows(page, "builderman")).toHaveCount(1);
  await expect(banRows(page, "builderman")).toContainText("Exploiting");
  await expect(card).toContainText("Banned for 3 days: Exploiting");
  await expect(page.getByText("sky_runner_7")).toHaveCount(0);
  await shot(page, info, "after ban");

  await nav(page, "Changes");
  await expect(changeRow(page, `Banned @builderman from ${GAME} for 3 days`)).toHaveCount(1);
  await shot(page, info, "changes after ban");
});

test("unbanning keeps the player's name, and undo doesn't duplicate the ban", async ({ page }, info) => {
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

  // Ban again, then undo the earlier unban: still one row for them.
  await card.getByRole("button", { name: "Ban…" }).click();
  await page.getByLabel("Reason they see").fill("Exploiting again");
  await dialog(page).getByRole("button", { name: "Ban", exact: true }).click();
  await expect(toast(page)).toContainText(`Banned ZoomZoom (@zoomzoom_99) from ${GAME}`);

  await nav(page, "Changes");
  await changeRow(page, `Unbanned ZoomZoom (@zoomzoom_99) from ${GAME}`).getByRole("button", { name: "Undo" }).click();
  await expect(toast(page)).toContainText("Undone");
  await shot(page, info, "changes after undo");

  await nav(page, "My game");
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(banRows(page, "zoomzoom_99")).toHaveCount(1);
  await shot(page, info, "ban list after undo");
});

test("player data says how many seconds ago the live server saved, and the kick asks first", async ({ page }, info) => {
  // Bug once fixed: "saved 0m ago" for a save 40 seconds old.
  await tab(page, "Player data");
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await page.getByRole("button", { name: "Player_2201558901" }).click();

  const warning = page.locator(".notice.warning").filter({ hasText: "live server right now" });
  await expect(warning).toContainText("saved 40 seconds ago");
  await expect(warning).not.toContainText("0m ago");
  const editor = page.getByLabel("Entry value as JSON");
  const lockTime = JSON.parse(await editor.inputValue()).lock.time as number;
  expect(Math.abs(Date.now() / 1000 - 40 - lockTime), "the sample's lock is 40 s old now, not when it was generated").toBeLessThan(30);
  await shot(page, info, "player in a live server");

  await warning.getByRole("button", { name: "Kick them…" }).click();
  await expect(dialog(page)).toHaveAccessibleName("Kick Player_2201558901 from the game?");
  await shot(page, info, "kick confirmation");
  await dialog(page).getByRole("button", { name: "Cancel" }).click();
  await expect(toast(page)).toHaveCount(0);

  await warning.getByRole("button", { name: "Kick them…" }).click();
  await dialog(page).getByRole("button", { name: "Kick them" }).click();
  await expect(toast(page)).toContainText("Kicked.");

  // Edit and save: the new value shows, and the save time is now.
  const value = JSON.parse(await editor.inputValue());
  value.data.coins = 9999;
  await editor.fill(JSON.stringify(value, null, 2));
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(toast(page)).toContainText("Saved. Undo it from Changes.");
  expect(JSON.parse(await editor.inputValue()).data.coins).toBe(9999);
  await shot(page, info, "after save");

  await nav(page, "Changes");
  await expect(changeRow(page, `Kicked @sky_runner_7 from ${GAME}`)).toHaveCount(1);
  await expect(changeRow(page, `Changed PlayerData › Player_2201558901 in ${GAME}`)).toHaveCount(1);
  await shot(page, info, "changes after kick and save");
});

test("an announcement asks before it goes to every server", async ({ page }, info) => {
  await page.getByPlaceholder("Update in 5 minutes").fill("Double coins weekend starts now!");
  await page.getByRole("button", { name: "Send announcement…" }).click();
  await expect(dialog(page)).toHaveAccessibleName("Send this to every live server?");
  await expect(dialog(page)).toContainText("Double coins weekend starts now!");
  await shot(page, info, "announcement confirmation");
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
  await expect(page.locator(".fact").filter({ hasText: "Project" }).first()).toContainText("SkyRush");
  await shot(page, info, "library, project chosen");
});
