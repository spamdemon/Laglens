// v0.35.1 Auto-spin, against the browser preview (src/clicker/demo.ts), whose pretend game gives
// Stone, Moss, Ember, Stone, Tide, Moss, Raiju, Stone, Ember, Kitsune (Legendary), Moss, Ryū (Mythic)
// and round again. Setting up (the spin button, the box, the list), what's still missing, stopping
// at a name, a misread name, a rarity by its words or its colour, the most spins, the checks, the
// history and tallies, the hotkey, the see-through window and the tiny bar.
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

async function open(page: Page) {
  await page.goto("/");
  await page.addStyleTag({ content: ".preview-banner { display: none }" });
  await page.getByRole("navigation").getByRole("button", { name: "Auto clicker", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Auto clicker", level: 1 })).toBeVisible();
}
const card = (page: Page) => page.locator(".spin-card");
const now = (page: Page) => page.locator(".clicker-now");
const start = (page: Page) => page.getByRole("button", { name: /Start auto-spin/ });
const keep = (page: Page) => page.getByRole("textbox", { name: /Keep list/ });

/** The spin button and the result box picked, no wait before starting, quick spins. */
async function setUp(page: Page) {
  await open(page);
  await page.getByRole("combobox", { name: /Wait before starting/ }).selectOption("0");
  await card(page).getByRole("combobox", { name: "Wait for the result" }).selectOption("500");
  await page.getByRole("button", { name: "Pick the spin button" }).click();
  await expect(card(page)).toContainText("Spin button at 960, 860");
  await page.getByRole("button", { name: "Draw the box", exact: true }).click();
  await expect(card(page)).toContainText("400 × 56 at 760, 236");
}

test("it says what's missing, one thing at a time, and the hotkey is on the button", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("heading", { name: "Auto-spin" })).toBeVisible();
  await expect(start(page)).toHaveText(/Start auto-spin \(F4\)/);
  await expect(start(page)).toBeDisabled();
  await expect(card(page)).toContainText("Pick where the spin button is first.");
  // Record moved off F8, which is quick load in Kakusei's own game window.
  await expect(page.getByRole("button", { name: "Record (F3)" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Key: Start or stop auto-spin" })).toHaveValue("F4");

  await page.getByRole("button", { name: "Pick the spin button" }).click();
  await expect(card(page)).toContainText("Spin button at 960, 860");
  await expect(card(page)).toContainText("Draw the box where the game shows what you got first.");
  await page.getByRole("button", { name: "Draw the box", exact: true }).click();
  await expect(card(page)).toContainText("400 × 56 at 760, 236");
  await expect(card(page)).toContainText("Add what you're after to the list first.");
  await keep(page).fill("Kitsune");
  await expect(start(page)).toBeEnabled();
  await expect(card(page)).toContainText("It never clicks a spot that reads Buy, Robux or Purchase, and stops after 100 spins at most.");

  // Pressing a key instead needs no spot; a recording needs one chosen.
  await card(page).getByRole("radio", { name: "Play a recording" }).click();
  await expect(card(page)).toContainText("Choose the recording that spins first.");
  await card(page).getByRole("combobox", { name: "The recording that spins" }).selectOption({ label: "Mine and sell" });
  await expect(start(page)).toBeEnabled();
  await card(page).getByRole("radio", { name: "Press a key" }).click();
  await expect(card(page).getByRole("combobox", { name: "The key that spins" })).toHaveValue("E");
  await expect(start(page)).toBeEnabled();
});

test("it spins until it reads one on the list, then shows each spin and the tallies", async ({ page }) => {
  await setUp(page);
  await keep(page).fill("Kitsune\nGolden dragon");
  await page.waitForTimeout(500);
  await start(page).click();
  await expect(now(page)).toContainText(/Auto-spin: spin \d+ of 100/);
  await expect(page.locator(".spin-found")).toHaveText(/Got “Kitsune” on spin 10/, { timeout: 15_000 });
  await expect(now(page)).toContainText("Got “Kitsune” on spin 10.");
  const spins = page.getByRole("list", { name: "Spins, newest first" }).getByRole("listitem");
  await expect(spins).toHaveCount(10);
  await expect(spins.first()).toContainText("10Kitsune★ on your list");
  await expect(spins.last()).toContainText("1Stone");
  const tally = page.getByRole("list", { name: "What it got, most first" }).getByRole("listitem");
  await expect(tally.first()).toHaveText("Stone ×3");
  await expect(tally.nth(1)).toHaveText("Ember ×2");
  await expect(tally).toHaveCount(6);
});

test("a name read with a letter wrong still counts, and says what was read", async ({ page }) => {
  await setUp(page);
  await keep(page).fill("Kitsun");
  await page.waitForTimeout(500);
  await start(page).click();
  await expect(now(page)).toContainText("Got “Kitsun” on spin 10 (read “Kitsune”).", { timeout: 15_000 });
});

test("the rarity box, by its words or by its colour", async ({ page }) => {
  await setUp(page);
  await page.getByRole("button", { name: "Draw the rarity box" }).click();
  await expect(card(page)).toContainText("200 × 30 at 860, 300");
  await expect(card(page)).toContainText("Add what you're after to the list first.");
  await page.getByRole("textbox", { name: /Rarities/ }).fill("Mythic");
  await page.waitForTimeout(500);
  await start(page).click();
  await expect(now(page)).toContainText("Got “Mythic” on spin 12.", { timeout: 15_000 });
  await expect(page.getByRole("list", { name: "Spins, newest first" }).getByRole("listitem").first()).toContainText("12RyūMythic★ on your list");

  // By colour: the gold of the pretend game's Legendary.
  await card(page).getByRole("radio", { name: "By its colour" }).click();
  // No colour picked yet, and nothing on the name list.
  await expect(card(page)).toContainText("Add what you're after to the list first.");
  // The colour the box shows now (the Mythic red just rolled), from a look at the boxes.
  await page.getByRole("button", { name: "Read the boxes now" }).click();
  await card(page).getByRole("button", { name: "Use the colour it shows now" }).click();
  await expect(card(page)).toContainText("#e63c50");
  await expect(page.getByLabel("What the boxes show now")).toContainText("Rarity: read by colour");
  await page.waitForTimeout(500);
  await start(page).click();
  // Round again: Ryū (Mythic) is the 12th spin.
  await expect(now(page)).toContainText("Got your rarity colour on spin 12: “Ryū”.", { timeout: 15_000 });
  await expect(page.getByRole("list", { name: "Spins, newest first" }).getByRole("listitem").nth(1)).toContainText("Another colour");
});

test("it stops after the most spins, and Stop keeps what it saw", async ({ page }) => {
  await setUp(page);
  await keep(page).fill("Nine-tailed sun");
  await card(page).getByRole("spinbutton", { name: "Most spins" }).fill("5");
  await page.waitForTimeout(500);
  await expect(card(page)).toContainText("stops after 5 spins at most.");
  await start(page).click();
  await expect(now(page)).toContainText("Spun 5 times without getting one on your list.", { timeout: 15_000 });
  await expect(page.getByRole("list", { name: "Spins, newest first" }).getByRole("listitem")).toHaveCount(5);
  await expect(page.locator(".spin-found")).toHaveCount(0);

  await card(page).getByRole("spinbutton", { name: "Most spins" }).fill("100");
  await page.waitForTimeout(500);
  await start(page).click();
  await expect(now(page)).toContainText(/Auto-spin: spin [1-9]/);
  await page.getByRole("button", { name: "Stop (F10)" }).click();
  await expect(now(page)).toContainText("Ready.");
  await expect(page.getByRole("list", { name: "Spins, newest first" }).getByRole("listitem").first()).toBeVisible();
});

test("its settings are checked before they're saved", async ({ page }) => {
  await setUp(page);
  await card(page).getByRole("spinbutton", { name: "Most spins" }).fill("0");
  await expect(card(page).getByRole("alert")).toHaveText("Spin from 1 to 10000 times at most.");
  await expect(start(page)).toBeDisabled();
  await card(page).getByRole("spinbutton", { name: "Most spins" }).fill("20000");
  await expect(card(page).getByRole("alert")).toHaveText("Spin from 1 to 10000 times at most.");
  await card(page).getByRole("spinbutton", { name: "Most spins" }).fill("50");
  await expect(card(page).getByRole("alert")).toHaveCount(0);
  await keep(page).fill("x".repeat(61));
  await expect(card(page).getByRole("alert")).toHaveText("Each of the names on the list must be 1 to 60 characters.");
  await keep(page).fill("Kitsune");
  await expect(card(page).getByRole("alert")).toHaveCount(0);
  // The spin hotkey can't share a key.
  await page.getByRole("combobox", { name: "Key: Start or stop auto-spin" }).selectOption("F6");
  await expect(page.getByRole("alert")).toHaveText("F6 is used twice: each hotkey needs its own key.");
  await expect(start(page)).toBeDisabled();
  await page.getByRole("combobox", { name: "Key: Start or stop auto-spin" }).selectOption("F2");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(start(page)).toHaveText(/Start auto-spin \(F2\)/);
});

test("reading the boxes now shows what each one reads", async ({ page }) => {
  await setUp(page);
  await page.getByRole("button", { name: "Draw the rarity box" }).click();
  await expect(card(page)).toContainText("200 × 30 at 860, 300");
  await page.getByRole("button", { name: "Read the boxes now" }).click();
  const seen = page.getByLabel("What the boxes show now");
  await expect(seen.getByRole("img", { name: "The result box now" })).toBeVisible();
  await expect(seen.getByRole("img", { name: "The rarity box now" })).toBeVisible();
  await expect(seen).toContainText("Result: “Ryū”");
  await expect(seen).toContainText("Rarity: “Mythic”");
  // Removing a box takes it off the page.
  await card(page).getByRole("button", { name: "Remove" }).last().click();
  await expect(card(page)).toContainText("Not drawn yet");
});

test("the see-through window: drag a box, too small, let go, click the spin button", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/?pick=name");
  const hint = page.locator(".boxpick-hint [role=status]");
  await expect(hint).toHaveText("Drag a box over where the game shows what you got.");
  // Too small first.
  await page.mouse.move(400, 200);
  await page.mouse.down();
  await page.mouse.move(404, 203);
  await page.mouse.up();
  await expect(hint).toHaveText("Too small: drag a box at least 8 pixels each way, around the whole word.");
  await page.mouse.move(400, 200);
  await page.mouse.down();
  await page.mouse.move(700, 260, { steps: 4 });
  await expect(page.locator(".boxpick-box.drawing")).toBeVisible();
  await page.mouse.up();
  await expect(hint).toHaveText("Box saved.");

  await page.goto("/?pick=rarity");
  await expect(page.locator(".boxpick-hint [role=status]")).toHaveText("Drag a box over where the game shows its rarity.");
  await page.keyboard.press("Escape");
  await expect(page.locator(".boxpick-hint [role=status]")).toHaveText("Let go: nothing changed.");

  await page.goto("/?pick=spot");
  await expect(page.locator(".boxpick-hint [role=status]")).toHaveText("Click the game's spin button.");
  await page.mouse.click(640, 600);
  await expect(page.locator(".boxpick-hint [role=status]")).toHaveText("Spin button at 640, 600.");

  await page.goto("/?pick=show");
  await expect(page.locator(".boxpick-hint [role=status]")).toHaveText("The auto-spin boxes. Click anywhere to close.");
});

// 0.35.2: drawing again sometimes got stuck, and there was no way to bring the game up first.
test("the see-through window counts down while you bring up the game, and 'Not yet' gives more time", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/?pick=name&wait=2");
  const hint = page.locator(".boxpick-hint [role=status]");
  await expect(hint).toHaveText("Bring up the game now: clicks go through to it. Drawing starts in 2…");
  await expect(page.locator(".boxpick")).toHaveClass(/waiting/);
  // A drag while it counts down is the game's, not a box.
  await page.mouse.move(300, 200);
  await page.mouse.down();
  await page.mouse.move(600, 260, { steps: 3 });
  await page.mouse.up();
  await expect(page.locator(".boxpick-box.drawing")).toHaveCount(0);
  await expect(hint).toHaveText("Drag a box over where the game shows what you got.", { timeout: 4000 });
  await expect(page.locator(".boxpick")).not.toHaveClass(/waiting/);
  // Not yet: clicks go through again for five seconds.
  await page.getByRole("button", { name: "Not yet (5 s)" }).click();
  await expect(hint).toHaveText("Bring up the game now: clicks go through to it. Drawing starts in 5…");
  await expect(page.getByRole("button", { name: /Not yet/ })).toHaveCount(0);
});

test("drawing again never gets stuck, and the time to bring up the game is kept", async ({ page }) => {
  await open(page);
  const wait = card(page).getByRole("combobox", { name: /give me time to bring up the game/ });
  await expect(wait).toHaveValue("3");
  await wait.selectOption("10");
  const draw = card(page).getByRole("button", { name: "Draw the box", exact: true });
  await draw.click();
  // Waiting on the see-through window, the button can still be pressed to open a fresh one.
  const waiting = card(page).getByRole("button", { name: "Drag over the result…" });
  await expect(waiting).toBeEnabled();
  await waiting.click();
  await expect(card(page)).toContainText("400 × 56 at 760, 236");
  await card(page).getByRole("button", { name: "Draw it again" }).first().click();
  await expect(card(page).getByRole("button", { name: "Draw it again" }).first()).toBeVisible();
  await page.reload();
  await page.addStyleTag({ content: ".preview-banner { display: none }" });
  await page.getByRole("navigation").getByRole("button", { name: "Auto clicker", exact: true }).click();
  await expect(card(page).getByRole("combobox", { name: /give me time to bring up the game/ })).toHaveValue("10");
});

test("the tiny bar has auto-spin once it's set up", async ({ page }) => {
  await page.setViewportSize({ width: 420, height: 60 });
  await page.goto("/?bar=1");
  await expect(page.getByRole("button", { name: "Start auto-spin" })).toBeDisabled();
});
