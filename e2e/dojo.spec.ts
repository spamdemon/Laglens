// v0.15 Dojo, against the browser preview (src/dojo/demo.ts): the status
// window, typing a passage and your own text, the training games, the day's
// training, starting over, and a game ending when you leave the page.
import { expect, test, type Page } from "@playwright/test";
import { SCENES, TACTICS } from "../src/dojo/tactics";

let consoleErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  consoleErrors = [];
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
  page.on("pageerror", (e) => consoleErrors.push(e.message));
});

test.afterEach(() => {
  expect(consoleErrors, "no errors in the console").toEqual([]);
});

async function open(page: Page, tab: "Status" | "Typing" | "Training" = "Status") {
  await page.goto("/");
  await page.addStyleTag({ content: ".preview-banner { display: none }" });
  await page.getByRole("navigation").getByRole("button", { name: "Dojo", exact: true }).click();
  await page.getByRole("tab", { name: tab }).click();
}
const status = (page: Page) => page.getByRole("region", { name: "Status" });
const result = (page: Page) => page.locator(".dojo-result");

test("the status window shows levels, and typing a passage earns typing XP", async ({ page }) => {
  await open(page);
  await expect(status(page)).toContainText("Level");
  await expect(status(page).locator(".status-num")).toHaveText("5");
  await expect(status(page)).toContainText("Student");
  await expect(status(page)).toContainText("4 days");
  await expect(status(page).locator(".skill-row")).toHaveCount(7);
  await expect(page.locator(".daily-list li")).toHaveCount(3);

  await page.getByRole("tab", { name: "Typing" }).click();
  await page.getByRole("radio", { name: /The Art of War/ }).click();
  await expect(page.getByText("Typing The Art of War.")).toBeVisible();
  await page.getByRole("button", { name: "Start Passage" }).click();
  await expect(page.locator(".type-head .sub")).toContainText("The Art of War");
  const text = (await page.locator(".type-box .sr-only").textContent())!;
  // One slip, fixed with Backspace: it still counts against accuracy.
  const box = page.getByLabel("Type the passage here");
  await box.pressSequentially("x", { delay: 5 });
  await expect(page.locator(".type-text .bad")).toHaveCount(1);
  await box.press("Backspace");
  await box.pressSequentially(text, { delay: 5 });

  await expect(result(page)).toContainText("wpm");
  await expect(result(page)).not.toContainText("100% accuracy");
  await expect(result(page)).toContainText(/\+\d+ Typing XP/);
  await result(page).getByRole("button", { name: "Back to the Dojo" }).click();
  await page.getByRole("tab", { name: "Status" }).click();
  await expect(page.locator(".recent-list li").first()).toContainText("Passage");
  await expect(page.locator(".recent-list li").first()).toContainText("just now");
});

test("your own text: added with curly quotes made plain, typed a part at a time, and deleted", async ({ page }) => {
  await open(page, "Typing");
  await page.getByRole("radio", { name: /Your own texts/ }).click();
  await page.getByRole("button", { name: "Add a text…" }).click();
  const dialog = page.getByRole("dialog", { name: "Add your own text" });
  await dialog.getByLabel("Title").fill("Morning rules");
  await dialog.getByLabel("Text").fill("\u201CRise early,\u201D she said \u2014 and don\u2019t look back.");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.locator(".toast")).toContainText('Added "Morning rules"');
  await expect(page.getByRole("radio", { name: /Morning rules/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("Typing Morning rules.")).toBeVisible();

  await page.getByRole("button", { name: "Start Passage" }).click();
  await expect(page.locator(".type-head .sub")).toContainText("Your text · part 1 of 1");
  await expect(page.locator(".type-box .sr-only")).toHaveText("\"Rise early,\" she said - and don't look back.");
  await page.getByRole("button", { name: "Stop (no score)" }).click();

  await page.getByRole("button", { name: "Delete Morning rules" }).click();
  await page.getByRole("dialog", { name: "Delete this text?" }).getByRole("button", { name: "Delete" }).click();
  await expect(page.locator(".toast")).toContainText('Deleted "Morning rules"');
  await expect(page.getByRole("radio", { name: /Morning rules/ })).toHaveCount(0);
});

test("pattern memory: remember the lit squares, and three misses end it", async ({ page }) => {
  await open(page, "Training");
  await page.getByRole("button", { name: "Train Pattern memory" }).click();
  const lit = await page.locator(".mem-cell.lit").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")!));
  expect(lit).toHaveLength(3);
  await expect(page.locator(".mem-grid")).toHaveAttribute("data-phase", "recall");
  for (const name of lit) await page.getByRole("button", { name, exact: true }).click();
  // Round two has four squares; miss three times.
  for (let k = 0; k < 3; k++) {
    await expect(page.locator(".mem-cell.lit")).toHaveCount(4);
    const now = await page.locator(".mem-cell.lit").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
    await expect(page.locator(".mem-grid")).toHaveAttribute("data-phase", "recall");
    const off = await page.locator(".mem-cell").evaluateAll((els, on) => els.map((e) => e.getAttribute("aria-label")!).find((n) => !on.includes(n))!, now);
    await page.getByRole("button", { name: off, exact: true }).click();
  }
  await expect(result(page)).toContainText("3 squares");
  await expect(result(page)).toContainText("+36 Memory XP");
});

test("quick maths and colour clash run on the clock", async ({ page }) => {
  await page.clock.install();
  await open(page, "Training");
  await page.getByRole("button", { name: "Train Quick maths" }).click();
  const q = (await page.locator(".maths-q").textContent())!;
  const [, a, op, b] = q.match(/(\d+) ([+−]) (\d+)/)!;
  await page.getByLabel("Your answer").fill(String(op === "+" ? Number(a) + Number(b) : Number(a) - Number(b)));
  await page.getByLabel("Your answer").press("Enter");
  await expect(page.locator(".type-meter")).toContainText("1 right");
  await page.clock.fastForward(61_000);
  await expect(result(page)).toContainText("1 right");
  await expect(result(page)).toContainText("+5 Logic XP");

  await result(page).getByRole("button", { name: "Back to the Dojo" }).click();
  await page.getByRole("button", { name: "Train Colour clash" }).click();
  for (let k = 0; k < 3; k++) {
    const ink = (await page.locator(".clash-word").getAttribute("data-ink"))!;
    await page.locator(".clash-answers").getByRole("button", { name: ink, exact: false }).click();
  }
  await page.keyboard.press("q"); // not a colour key: nothing happens
  await expect(page.locator(".type-meter")).toContainText("3 points");
  await page.clock.fastForward(31_000);
  await expect(result(page)).toContainText("3 points");
});

test("quick draw: too soon doesn't count, five strikes give an average", async ({ page }) => {
  await page.clock.install();
  await open(page, "Training");
  await page.getByRole("button", { name: "Train Quick draw" }).click();
  const pad = page.locator(".draw-pad");
  await pad.click();
  await pad.click(); // before the signal
  await expect(pad).toContainText("Too soon");
  for (let k = 0; k < 5; k++) {
    await pad.click();
    await page.clock.fastForward(4_100);
    await expect(pad).toHaveText("Strike!");
    await page.clock.fastForward(250);
    await pad.click();
  }
  await expect(result(page)).toContainText("ms");
  await expect(result(page)).toContainText("Speed XP");
});

test("spot the tactic: ten scenes, each with a calm answer", async ({ page }) => {
  await open(page, "Training");
  await page.getByRole("button", { name: "Train Spot the tactic" }).click();
  for (let k = 0; k < 10; k++) {
    const text = (await page.locator(".tactic-scene").textContent())!;
    const scene = SCENES.find((s) => s.text === text)!;
    const name = TACTICS.find((t) => t.id === scene.tactic)!.name;
    await page.getByRole("group", { name: "Which tactic is this?" }).getByRole("button", { name, exact: true }).click();
    await expect(page.locator(".tactic-answer")).toContainText(`Right: ${name}.`);
    await expect(page.locator(".tactic-answer")).toContainText(scene.answer);
    await page.getByRole("button", { name: k < 9 ? "Next scene" : "See my score" }).click();
  }
  await expect(result(page)).toContainText("10 / 10");
  await expect(result(page)).toContainText("+100 Awareness XP");
  await expect(result(page)).toContainText("New best");
});

test("number hunt ends if you leave the page, and Start over clears the levels", async ({ page }) => {
  await open(page, "Training");
  await page.getByRole("button", { name: "Train Number hunt" }).click();
  await page.getByRole("button", { name: "1", exact: true }).click();
  await expect(page.locator(".hunt-cell.found")).toHaveCount(1);
  await page.getByRole("navigation").getByRole("button", { name: "Scan", exact: true }).click();
  await page.getByRole("navigation").getByRole("button", { name: "Dojo", exact: true }).click();
  await expect(page.locator(".hunt-grid")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Train Number hunt" })).toBeVisible();

  await page.getByRole("tab", { name: "Status" }).click();
  await page.getByRole("button", { name: "Start over…" }).click();
  await page.getByRole("dialog", { name: "Start over?" }).getByRole("button", { name: "Start over" }).click();
  await expect(page.locator(".toast")).toContainText("starts over from level 1");
  await expect(status(page).locator(".status-num")).toHaveText("1");
  await expect(status(page)).toContainText("Beginner");
  await expect(status(page)).toContainText("0 days");
  await expect(page.getByRole("button", { name: "Start over…" })).toBeDisabled();
});

test("the day's three games give a bonus once all are done", async ({ page }) => {
  // A day whose training is a passage, colour clash and number hunt.
  await page.clock.install({ time: new Date("2026-12-19T10:00:00") });
  await open(page);
  await page.getByRole("button", { name: "Start over…" }).click();
  await page.getByRole("dialog", { name: "Start over?" }).getByRole("button", { name: "Start over" }).click();
  const names = await page.locator(".daily-list li strong").allTextContents();
  expect(names).toHaveLength(3);
  // Finish each the quickest way: Stop doesn't count, so play each to its end.
  for (const [k, name] of names.entries()) {
    await page.getByRole("button", { name: `Start: ${name}` }).click();
    await finishQuickly(page, name);
    await expect(result(page)).toContainText("XP");
    if (k === 2) await expect(result(page)).toContainText("+50 XP: today's training done");
    else await expect(result(page)).not.toContainText("today's training done");
    await result(page).getByRole("button", { name: "Back to the Dojo" }).click();
    await page.getByRole("tab", { name: "Status" }).click();
  }
  await expect(page.locator(".daily-list li.done")).toHaveCount(3);
  await expect(page.locator(".recent-list li")).toHaveCount(3);
  await expect(page.locator(".card", { hasText: "Today's training" })).toContainText("done for today");
  await expect(status(page)).toContainText("Total XP");
});

/** Plays a game to its end as fast as a test can. */
async function finishQuickly(page: Page, name: string) {
  switch (name) {
    case "Passage": {
      const text = (await page.locator(".type-box .sr-only").textContent())!;
      await page.getByLabel("Type the passage here").pressSequentially(text, { delay: 2 });
      return;
    }
    case "60-second sprint":
      await page.getByLabel("Type the highlighted word").pressSequentially("a", { delay: 2 });
      await page.clock.fastForward(61_000);
      return;
    case "Falling words":
      for (let k = 0; k < 4; k++) await page.clock.fastForward(12_000);
      return;
    case "Pattern memory":
      for (let k = 0; k < 3; k++) {
        await expect(page.locator(".mem-grid")).toHaveAttribute("data-phase", "show");
        const on = await page.locator(".mem-cell.lit").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
        await page.clock.fastForward(2_000);
        const off = await page.locator(".mem-cell").evaluateAll((els, on) => els.map((e) => e.getAttribute("aria-label")!).find((n) => !on.includes(n))!, on);
        await page.getByRole("button", { name: off, exact: true }).click();
        await page.clock.fastForward(800);
      }
      return;
    case "Number hunt":
      for (let n = 1; n <= 25; n++) await page.locator(".hunt-grid").getByRole("button", { name: String(n), exact: true }).click();
      return;
    case "Colour clash":
      await page.clock.fastForward(31_000);
      return;
    case "Quick draw":
      for (let k = 0; k < 5; k++) {
        await page.locator(".draw-pad").click();
        await page.clock.fastForward(4_100);
        await page.locator(".draw-pad.go").click();
      }
      return;
    case "Quick maths":
      await page.clock.fastForward(61_000);
      return;
    case "Spot the tactic":
      for (let k = 0; k < 10; k++) {
        await page.locator(".tactic-option").first().click();
        await page.getByRole("button", { name: k < 9 ? "Next scene" : "See my score" }).click();
      }
      return;
  }
}
