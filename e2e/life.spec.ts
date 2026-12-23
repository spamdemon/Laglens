// v0.18 Kakusei Life, against the browser preview (src/life/demo.ts): the
// sample life, training, the tabs, a choice, starting a new life in a chosen
// world and year, living to the end, and the graveyard. v0.19: skills, the
// body, towns and libraries, the Crossroads and its one ladder, the Codex.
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

async function open(page: Page, query = "") {
  await page.goto(`/${query}`);
  await page.addStyleTag({ content: ".preview-banner { display: none }" });
  await page.getByRole("navigation").getByRole("button", { name: "Life", exact: true }).click();
}
const sheet = (page: Page) => page.locator(".life-sheet");
const meter = (page: Page, name: string) => sheet(page).getByRole("meter", { name, exact: true });

/** Answers questions and closes fight reports until neither is showing. */
async function clearModals(page: Page) {
  for (let i = 0; i < 10; i++) {
    if (await page.locator(".life-choices").isVisible()) await page.locator(".life-choices .btn").first().click();
    else if (await page.locator(".modal .btn.primary").isVisible()) await page.locator(".modal .btn.primary").click();
    else return;
  }
}

test("the sample life shows who you are, and training spends time and grows a stat", async ({ page }) => {
  await open(page);
  await expect(sheet(page)).toContainText("Aoi Ishida");
  await expect(sheet(page)).toContainText("age 17");
  await expect(sheet(page)).toContainText("979, the Present");
  await expect(sheet(page)).toContainText(/Ki reading \d+/);
  // One ladder for every world: Tenka's scale lifts even a student high on it.
  await expect(sheet(page).locator(".life-status .life-rank")).toHaveText("S");
  await expect(sheet(page).locator(".life-status")).toContainText(/[\d,]+ universal power/);
  await expect(sheet(page).locator(".life-status")).toContainText("At Jade Gate City");
  await expect(sheet(page).locator(".life-body")).toContainText("No wounds.");
  const dots = await page.locator(".life-dots i.on").count();
  expect(dots).toBeGreaterThan(1);
  await expect(page.locator(".life-year-block").first()).toContainText("Age 17");

  await page.getByRole("tab", { name: "Train", exact: true }).click();
  const before = Number(await meter(page, "Body").getAttribute("aria-valuenow"));
  await page.locator(".life-action", { hasText: "Train your body" }).click();
  await expect(page.locator(".life-latest")).toContainText(/\(\+\d+\.\d body\)/);
  await expect(page.locator(".life-dots i.on")).toHaveCount(dots - 1);
  expect(Number(await meter(page, "Body").getAttribute("aria-valuenow"))).toBeGreaterThanOrEqual(before);

  // The story keeps it, under this year.
  await page.getByRole("tab", { name: "Story", exact: true }).click();
  await expect(page.locator(".life-year-block").first()).toContainText(/body\)/);
});

test("powers, people, path and graveyard tabs show this world's rules", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Powers", exact: true }).click();
  await expect(page.locator(".life-powers")).toContainText("Raw life energy");
  await expect(page.locator(".life-tech")).toHaveCount(3);
  await expect(page.locator(".life-powers")).toContainText("Sense (asleep)");
  await expect(page.locator(".life-powers")).toContainText("Keen nose");
  await expect(page.locator(".life-locked summary")).toContainText(/Not yet \(\d+\)/);

  await page.getByRole("tab", { name: "People", exact: true }).click();
  await expect(page.locator(".life-person").first()).toContainText("Yuzu");
  await expect(page.locator(".life-person").first()).toContainText("mother");
  // A teacher who died is still remembered, at the end and with no buttons.
  const gone = page.locator(".life-person.gone");
  await expect(gone).toHaveCount(1);
  await expect(gone.locator("button")).toHaveCount(0);

  await page.getByRole("tab", { name: "Path", exact: true }).click();
  await expect(page.locator(".life-path-now")).toContainText("Martial school");
  await expect(page.locator(".life-ranks li.on")).toHaveText(/Senior disciple/);

  await page.getByRole("tab", { name: "Graveyard", exact: true }).click();
  await expect(page.locator(".life-grave")).toHaveCount(3);
  await expect(page.locator(".life-grave").first()).toContainText("Rin Amagi");
  await expect(page.locator(".life-grave").first()).toContainText("Buried 3 d ago");
  await expect(page.locator(".life-grave").first().locator(".life-rank")).toHaveText("A");
  await expect(page.locator(".life-grave").first()).toContainText("«Survivor»");
  await expect(page.locator(".life-grave").first()).toContainText("Best skills: Danger Sense, Shadow Meld, Quick Feet.");
});

test("skills have a rarity, a fighting use, an everyday use and a catch, and practice grows them", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Skills", exact: true }).click();
  const card = page.locator(".life-skill", { hasText: "Green Thumb" });
  await expect(card).toContainText("Common");
  await expect(card).toContainText("level 1/10");
  await expect(card).toContainText("Fight:");
  await expect(card).toContainText("Life:");
  await expect(card).toContainText("Catch:");
  await expect(page.locator(".life-skill.rar-uncommon", { hasText: "Field Medic" })).toBeVisible();
  // Fusions it's halfway to, and the gift of its people.
  await expect(page.locator(".life-leads")).toContainText("Field Medic + Second Wind → Mender's Hands");
  await expect(page.locator(".life-skill", { hasText: "Human Spark" })).toContainText("Race gift");
  await expect(page.locator(".life-gear")).toContainText("Rune of Sight, Rune of Plenty");

  // The sample is close to the next level: one practice gets there and starts the bar again.
  await expect(card.getByRole("meter")).toHaveAttribute("aria-valuenow", "79");
  await page.locator(".life-action", { hasText: "Practise Green Thumb (lv 1)" }).click();
  await expect(page.locator(".life-latest")).toContainText("Green Thumb");
  await expect(card).toContainText("level 2/10");
  await expect(page.locator(".life-action", { hasText: "Practise Green Thumb (lv 2)" })).toBeVisible();

  // A real fight reports both ranks on the one ladder.
  await page.getByRole("tab", { name: "Fight", exact: true }).click();
  await page.locator(".life-action", { hasText: "Look for a real fight" }).click();
  const report = page.getByRole("dialog");
  await expect(report).toContainText(/your rank (F|E|D|C|B|A|S|SS|SSS), theirs (F|E|D|C|B|A|S|SS|SSS)/);
});

test("towns have libraries to read in, shops and engravers, and travel changes where you are", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "World", exact: true }).click();
  await expect(page.locator(".life-map-place.here")).toContainText("Jade Gate City");
  await expect(page.locator(".life-map-place.unknown")).toContainText("Somewhere hidden");
  // A book already started is on top; reading it moves it on.
  const book = page.locator(".life-action", { hasText: "Living Library" });
  await expect(book).toContainText("(22%)");
  await book.click();
  await expect(page.locator(".life-latest")).toContainText("Living Library");
  await expect(page.locator(".life-action", { hasText: "Living Library" })).not.toContainText("(22%)");
  // Shelves fold away until opened.
  const shelf = page.locator(".life-shelf", { hasText: "Skill books" });
  await expect(shelf.locator(".life-action").first()).toBeHidden();
  await shelf.locator("summary").click();
  await expect(shelf.locator(".life-action").first()).toBeVisible();
  await expect(page.locator(".life-action", { hasText: "Buy Plain jade bead (25 gold)" })).toBeEnabled();

  await page.locator(".life-action", { hasText: "Go to Farm Village" }).click();
  await expect(page.locator(".life-latest")).toContainText("Farm Village");
  await expect(sheet(page).locator(".life-status")).toContainText("At Farm Village");
  await expect(page.locator(".life-map-place.here")).toContainText("Farm Village");
});

test("the Crossroads puts every world on one ladder, and the Codex explains it all", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Crossroads", exact: true }).click();
  await expect(page.locator(".life-cross .notice")).toContainText("Reach power 6 of 10 in your world");
  await expect(page.locator(".life-ranks-key .life-rank")).toHaveCount(12);
  // Thirty champions, three per world, and you.
  await expect(page.locator(".life-ladder li")).toHaveCount(31);
  await expect(page.locator(".life-ladder li").first()).toContainText("The Veiled Sky-Judge");
  await expect(page.locator(".life-ladder li.you")).toContainText("Aoi Ishida");
  await expect(page.locator(".life-ladder li").first().getByRole("button", { name: "Challenge" })).toBeDisabled();

  await page.getByRole("tab", { name: "Codex", exact: true }).click();
  await expect(page.getByLabel("Search the Codex")).toHaveAttribute("placeholder", /Search \d{3} articles/);
  await page.getByLabel("Codex section").selectOption("Champions");
  await expect(page.locator(".life-codex > .faint").first()).toContainText(/^30 of \d+ articles\.$/);
  await page.getByLabel("Codex section").selectOption("All");
  await page.getByLabel("Search the Codex").fill("spell eater");
  const entry = page.locator(".life-codex-entry", { hasText: "Spell Eater" }).first();
  await expect(entry).toContainText("Catch");
  await page.getByLabel("Search the Codex").fill("green thumb");
  await expect(page.locator(".life-codex-entry", { hasText: "Green Thumb" }).first().locator(".life-badge")).toHaveText("Yours");
});

test("a new life in a chosen world, year and family; a rare family says what only it can train", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "New life" }).first().click();
  await expect(page.getByRole("dialog", { name: "Start a new life?" })).toContainText("Aoi's life ends here");
  await page.getByRole("button", { name: "End this life" }).click();

  await expect(page.getByRole("radio", { name: /The Hidden Valleys/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.locator(".life-worlds .life-world")).toHaveCount(10);
  await page.getByRole("radio", { name: /The Tome Kingdom/ }).click();
  await expect(page.locator(".life-world-about")).toContainText("Mana");
  await page.locator("#life-origin").selectOption("null");
  await expect(page.locator(".life-unique")).toContainText("Null conditioning");
  await page.locator("#life-year").fill("500");
  await expect(page.getByText("Born in year 500 of 1000: the Age of Houses")).toBeVisible();
  await page.getByLabel("Name").fill("Tomas");
  await page.getByRole("radio", { name: "Boy" }).check();
  await page.getByRole("button", { name: "Be born" }).click();

  await expect(sheet(page)).toContainText("Tomas");
  await expect(sheet(page)).toContainText("Boy, age 0");
  await expect(sheet(page)).toContainText("500, the Age of Houses");
  await expect(sheet(page)).toContainText("Null-born");
  await expect(sheet(page)).toContainText("None: no power at all");
  await expect(page.locator(".life-latest")).toContainText("You were born a boy in The Tome Kingdom, in year 500");
  // A baby can't do anything yet.
  await page.getByRole("tab", { name: "Train", exact: true }).click();
  await expect(page.locator(".life-action", { hasText: "Train your body" })).toBeDisabled();
});

test("living to the end buries the life, and you can be born again elsewhere", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  for (let i = 0; i < 80 && !(await page.locator(".life-death").isVisible()); i++) {
    await clearModals(page);
    if (await page.locator(".life-death").isVisible()) break;
    await page.getByRole("button", { name: "+5 years" }).click();
  }
  await clearModals(page);
  const death = page.locator(".life-death");
  await expect(death).toContainText("Aoi Ishida, 962–");
  await expect(death).toContainText(/Died at \d+/);
  // Only what can still be looked at.
  await expect(page.getByRole("tab")).toHaveText(["Story", "Skills", "Powers", "People", "Codex", "Graveyard"]);
  await page.getByRole("tab", { name: "Graveyard", exact: true }).click();
  await expect(page.locator(".life-grave")).toHaveCount(4);
  await expect(page.locator(".life-grave").first()).toContainText("Aoi Ishida");
  await expect(page.locator(".life-grave").first()).toContainText("Buried just now");
  await expect(page.locator(".life-grave").first().locator(".life-rank")).toHaveCount(1);
  await expect(death).toContainText(/Your soul carries: .+\(lv \d+\)/);
  await expect(death).toContainText(/Soul weight after this life: ×1\.\d\d/);

  await death.getByLabel("World to be born in").selectOption("heroes");
  await death.getByRole("button", { name: "Be born again in Hero City" }).click();
  await expect(sheet(page)).toContainText("age 0");
  await expect(page.locator(".page-head .sub")).toContainText("Hero City");
  await expect(page.locator(".life-latest")).toContainText("You remember fragments of another life: Aoi of Tenka, Under-Heaven");
  await expect(sheet(page).locator(".life-status")).toContainText(/soul ×1\.\d\d \(1 past life\)/);
});

test("a question must be answered before anything else, and clearing the graveyard asks first", async ({ page }) => {
  await open(page);
  // Age until a question comes (the sample's next years always bring one).
  for (let i = 0; i < 12 && !(await page.locator(".life-choices").isVisible()); i++) {
    if (await page.locator(".modal .btn.primary").isVisible()) await page.locator(".modal .btn.primary").click();
    else await page.getByRole("button", { name: "Age +1 year" }).click();
  }
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".life-choices .btn").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog.locator(".life-choices")).toBeVisible();
  const label = (await dialog.locator(".life-choices .btn").first().textContent())!.trim();
  await dialog.locator(".life-choices .btn").first().click();
  await clearModals(page);
  await page.getByRole("tab", { name: "Story", exact: true }).click();
  await expect(page.locator(".life-year-block").first()).toContainText(`You chose: ${label}.`);

  await page.getByRole("tab", { name: "Graveyard", exact: true }).click();
  await page.getByRole("button", { name: "Clear the graveyard" }).click();
  await page.getByRole("button", { name: "Keep it" }).click();
  await expect(page.locator(".life-grave")).toHaveCount(3);
  await page.getByRole("button", { name: "Clear the graveyard" }).click();
  await page.getByRole("button", { name: "Clear 3 graves" }).click();
  await expect(page.getByText("No lives have ended yet.")).toBeVisible();
});

test("an empty start shows the start screen with no graveyard", async ({ page }) => {
  await open(page, "?life=new");
  await expect(page.getByRole("heading", { name: "Choose a world" })).toBeVisible();
  await expect(page.getByText("Lives that ended")).toHaveCount(0);
  await page.getByLabel("Any year, by chance").check();
  await expect(page.locator("#life-year")).toBeDisabled();
  await page.getByRole("button", { name: "Be born" }).click();
  await expect(sheet(page)).toContainText("age 0");
});
