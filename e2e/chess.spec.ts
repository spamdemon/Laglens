// v0.34 Chess, against the browser preview (src/chess/demo.ts): the sample game and record, moving by
// click, keyboard and typing, Kakusei's answer, undo, a two-player checkmate that lands in the record,
// resigning, a new game, clearing the record, and the 3D board (or the flat one where 3D can't draw).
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

async function open(page: Page, view: "flat" | "3d" = "flat") {
  await page.goto("/");
  await page.evaluate((v) => localStorage.setItem("kakusei.chess.view", v), view);
  await page.addStyleTag({ content: ".preview-banner { display: none }" });
  await page.getByRole("navigation").getByRole("button", { name: "Chess", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Chess", level: 1 })).toBeVisible();
}
const sq = (page: Page, name: string) => page.getByRole("grid", { name: /Chess board/ }).getByRole("button", { name: new RegExp(`^${name},`) });
const moves = (page: Page) => page.getByRole("list", { name: "Moves" }).locator("li");
const status = (page: Page) => page.locator(".chess-status");
const recordRow = (page: Page, level: string) => page.getByRole("region", { name: "Your record" }).getByRole("row", { name: new RegExp(level) });

test("the sample: a game in progress against the General, and a record by level", async ({ page }) => {
  await open(page);
  await expect(page.getByText("Against the General 将. You're red (you move first).")).toBeVisible();
  await expect(status(page)).toHaveText("Your move.");
  await expect(moves(page)).toHaveCount(9);
  await expect(moves(page).nth(0)).toHaveText("1. e4 e5");
  await expect(moves(page).nth(5)).toHaveText("6. O-O O-O");
  await expect(moves(page).nth(8)).toHaveText("9. h3 h6");
  await expect(sq(page, "g1")).toHaveAccessibleName("g1, red king");
  await expect(sq(page, "a7")).toHaveAccessibleName("a7, purple bishop");
  await expect(page.getByText("Even on material.")).toBeVisible();
  await expect(recordRow(page, "Foot soldier")).toContainText(/2\s*0\s*0/);
  await expect(recordRow(page, "Samurai")).toContainText(/1\s*1\s*1/);
  await expect(recordRow(page, "General")).toContainText(/1\s*2\s*0/);
  await expect(recordRow(page, "Warlord")).toContainText(/0\s*0\s*0/);
  await expect(page.getByText("1 game for two players.")).toBeVisible();
  await expect(page.getByRole("region", { name: "The pieces" }).locator("li")).toHaveCount(6);
});

test("click a pawn and where it goes: Kakusei answers, and Undo takes back the pair", async ({ page }) => {
  await open(page);
  await sq(page, "d3").click();
  await expect(sq(page, "d3")).toHaveAccessibleName("d3, red pawn, picked up");
  await expect(sq(page, "d4")).toHaveAccessibleName("d4, empty, can move here");
  await sq(page, "d4").click();
  await expect(sq(page, "d4")).toHaveAccessibleName("d4, red pawn");
  await expect(moves(page)).toHaveCount(10);
  await expect(moves(page).nth(9)).toHaveText(/^10\. d4 \S+$/, { timeout: 15_000 });
  await expect(status(page)).toHaveText("Your move.");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(moves(page)).toHaveCount(9);
  await expect(sq(page, "d3")).toHaveAccessibleName("d3, red pawn");
  await expect(sq(page, "d4")).toHaveAccessibleName("d4, empty");
  await expect(status(page)).toHaveText("Your move.");
});

test("typing a move: a bad one says so where you typed, a good one plays", async ({ page }) => {
  await open(page);
  const box = page.getByLabel("Type a move");
  await box.fill("Qh8");
  await box.press("Enter");
  await expect(page.getByRole("alert")).toHaveText(`"Qh8" isn't a move you can play here. Try e2e4 or Nf3.`);
  await expect(box).toHaveAttribute("aria-invalid", "true");
  await expect(moves(page)).toHaveCount(9);
  await box.fill("Re1");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(sq(page, "e1")).toHaveAccessibleName("e1, red rook");
  await expect(moves(page).nth(9)).toHaveText(/^10\. Re1 \S+$/, { timeout: 15_000 });
  await expect(box).toHaveValue("");
});

test("the board by keyboard: arrows move between squares, Enter picks up and puts down", async ({ page }) => {
  await open(page);
  await sq(page, "c3").focus();
  await page.keyboard.press("Enter");
  await expect(sq(page, "c3")).toHaveAccessibleName("c3, red pawn, picked up");
  await page.keyboard.press("ArrowUp");
  await expect(sq(page, "c4")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(sq(page, "c4")).toHaveAccessibleName("c4, red pawn");
  await expect(moves(page).nth(9)).toHaveText(/^10\. c4 \S+$/, { timeout: 15_000 });
});

test("two players: the quickest checkmate ends the game and counts in the record", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "New game" }).click();
  const dlg = page.getByRole("dialog", { name: "New game" });
  await expect(dlg).toContainText("This game isn't over. Starting a new one leaves it, and it won't count.");
  await dlg.getByLabel("Two players on this PC").check();
  await expect(dlg.getByText("How strong")).toHaveCount(0);
  await dlg.getByRole("button", { name: "Start" }).click();
  await expect(page.getByText("Two players on this PC. Red moves first.")).toBeVisible();
  await expect(moves(page)).toHaveText(["No moves yet."]);
  for (const [a, b] of [["f2", "f3"], ["e7", "e5"], ["g2", "g4"], ["d8", "h4"]]) {
    await sq(page, a).click();
    await sq(page, b).click();
  }
  await expect(status(page)).toHaveText("Checkmate. Purple wins.");
  await expect(moves(page)).toHaveText(["1. f3 e5", "2. g4 Qh4#"]);
  await expect(page.getByText("2 games for two players.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Resign" })).toBeDisabled();
  await expect(page.getByLabel("Type a move")).toBeDisabled();
});

test("resigning asks first, then goes in the record as a loss to that level", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Resign" }).click();
  const dlg = page.getByRole("dialog", { name: "Resign this game?" });
  await expect(dlg).toContainText("It goes in your record as a loss to the General.");
  await dlg.getByRole("button", { name: "Keep playing" }).click();
  await expect(dlg).toHaveCount(0);
  await expect(recordRow(page, "General")).toContainText(/1\s*2\s*0/);
  await page.getByRole("button", { name: "Resign" }).click();
  await dlg.getByRole("button", { name: "Resign" }).click();
  await expect(status(page)).toHaveText("You resigned to the General.");
  await expect(recordRow(page, "General")).toContainText(/1\s*3\s*0/);
});

test("a new game against the Warlord as purple: Kakusei moves first", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "New game" }).click();
  const dlg = page.getByRole("dialog", { name: "New game" });
  await dlg.getByRole("radio", { name: /Warlord/ }).check();
  await dlg.getByLabel("Purple").check();
  await dlg.getByRole("button", { name: "Start" }).click();
  await expect(page.getByText("Against the Warlord 覇王. You're purple (Kakusei moves first).")).toBeVisible();
  await expect(page.getByRole("grid", { name: "Chess board, purple at the bottom" })).toBeVisible();
  await expect(moves(page)).toHaveCount(1, { timeout: 15_000 });
  await expect(moves(page).nth(0)).toHaveText(/^1\. \S+$/);
  await expect(status(page)).toHaveText("Your move.");
});

test("clearing the record asks first and keeps the game on the board", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Clear the record" }).click();
  const dlg = page.getByRole("dialog", { name: "Clear your chess record?" });
  await expect(dlg).toContainText("All 9 finished games go, and this can't be undone.");
  await dlg.getByRole("button", { name: "Clear the record" }).click();
  await expect(recordRow(page, "General")).toContainText(/0\s*0\s*0/);
  await expect(page.getByText("0 games for two players.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Clear the record" })).toHaveCount(0);
  await expect(moves(page)).toHaveCount(9);
});

test("3D: the armoured board draws and takes clicks, or the flat one stands in with a note", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "3d");
  await expect(page.getByRole("radio", { name: "3D" })).toHaveAttribute("aria-checked", "true");
  const canvas = page.locator(".chess-3d canvas");
  const note = page.getByText("This PC can't draw the 3D board, so here's the flat one.");
  await expect(canvas.or(note)).toBeVisible();
  if (await canvas.count()) {
    // Click the c3 pawn's square on the board itself, then c4 (where they sit from the player's seat).
    const box = (await page.locator(".chess-3d").boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.337, box.y + box.height * 0.604);
    await page.mouse.click(box.x + box.width * 0.337, box.y + box.height * 0.497);
    await expect(moves(page).nth(9)).toHaveText(/^10\. c4 \S+$/, { timeout: 15_000 });
    await expect(page.getByRole("button", { name: "Turn the board left" })).toBeVisible();
    await page.getByRole("button", { name: "From above" }).click();
    await page.getByRole("button", { name: "Turn the board right" }).click();
  } else {
    await expect(page.getByRole("grid", { name: /Chess board/ })).toBeVisible();
  }
  // Moves typed in 3D play the same.
  const n = await moves(page).count();
  await page.getByLabel("Type a move").fill("a3");
  await page.getByLabel("Type a move").press("Enter");
  await expect(moves(page).nth(n)).toHaveText(new RegExp(`^${n + 1}\\. a3 \\S+$`), { timeout: 15_000 });
  await page.getByRole("radio", { name: "Flat" }).click();
  await expect(sq(page, "a3")).toHaveAccessibleName("a3, red pawn");
});
