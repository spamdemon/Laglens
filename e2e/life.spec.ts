// v0.18 Kakusei Life, against the browser preview (src/life/demo.ts): the
// sample life, training, the tabs, a choice, starting a new life in a chosen
// world and year, living to the end, and the graveyard. v0.19: skills, the
// body, towns and libraries, the Crossroads and its one ladder, the Codex.
// v0.20: worlds that open one by one, the Soul and Gods tabs, judgment, the
// stall, the time loop, the Plain World and custom starts.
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

/** Answers the judge: a boon if you rose, three trials if you fell. */
async function judgedThrough(page: Page) {
  const death = page.locator(".life-death");
  for (let i = 0; i < 4; i++) {
    if (await death.locator(".life-trial .btn").first().isVisible()) await death.locator(".life-trial .btn").first().click();
    else if (await death.locator(".life-boons .life-action").first().isVisible()) await death.locator(".life-boons .life-action").first().click();
  }
  await expect(death).toContainText(/This life is worth \d+ legacy points/);
}

/** Ages the sample life until it ends. */
async function liveToTheEnd(page: Page) {
  for (let i = 0; i < 80 && !(await page.locator(".life-death").isVisible()); i++) {
    await clearModals(page);
    if (await page.locator(".life-death").isVisible()) break;
    await page.getByRole("button", { name: "+5 years" }).click();
  }
  await clearModals(page);
}

async function open(page: Page, query = "") {
  await page.goto(`/${query}`);
  await page.addStyleTag({ content: ".preview-banner { display: none }" });
  await page.getByRole("navigation").getByRole("button", { name: "Life", exact: true }).click();
}
const sheet = (page: Page) => page.locator(".life-sheet");
/** The Age dock: age up, points and the focus, pinned to the top of the page. */
const dock = (page: Page) => page.locator(".life-dock");
const meter = (page: Page, name: string) => sheet(page).getByRole("meter", { name, exact: true });

/** Since 0.27 a real fight waits for your moves: plays the one under way out (Auto) and leaves the spoils. */
async function playOut(page: Page) {
  await page.locator(".life-battle:has(.life-bt-moves)").getByRole("button", { name: /^Auto/ }).click();
  const spoils = page.getByRole("dialog", { name: "After the fight" });
  if (await spoils.isVisible()) await spoils.getByRole("button", { name: /^Leave/ }).click();
}

/** Plays out fights (Auto), leaves the spoils, answers questions and closes fight reports until none is showing. */
async function clearModals(page: Page) {
  for (let i = 0; i < 12; i++) {
    const battle = page.locator(".life-battle:has(.life-bt-moves)");
    if (await battle.isVisible()) await battle.getByRole("button", { name: /^Auto/ }).click();
    else if (await page.getByRole("dialog", { name: "After the fight" }).isVisible()) await page.getByRole("dialog", { name: "After the fight" }).getByRole("button", { name: /^Leave/ }).click();
    else if (await page.locator(".life-choices").isVisible()) await page.locator(".life-choices .btn").first().click();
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
  await expect(page.locator(".life-tech")).toHaveCount(2);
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
  // A pace skill says what it does for your time.
  const door = page.locator(".life-skill.rar-uncommon", { hasText: "Open Door" });
  await expect(door).toBeVisible();
  await expect(door.locator(".life-skill-line.pace")).toHaveText("Pace: +1 social point a year");
  // Fusions it's halfway to, and the gift of its people.
  await expect(page.locator(".life-leads")).toContainText("Quick Feet + Soft Step → Shadow Meld");
  await expect(page.locator(".life-skill", { hasText: "Human Spark" })).toContainText("Race gift");
  await expect(page.locator(".life-gear")).toContainText("Rune of Swiftness");
  // The family name's gift, there from birth.
  await expect(page.locator(".life-skill", { hasText: "Strong Backs" })).toContainText("Common");

  // The sample is close to the next level: one practice gets there and starts the bar again.
  await expect(card.getByRole("meter")).toHaveAttribute("aria-valuenow", "33");
  await page.locator(".life-action", { hasText: "Practise Green Thumb (lv 1)" }).click();
  await expect(page.locator(".life-latest")).toContainText("Green Thumb");
  await expect(card).toContainText("level 2/10");
  await expect(page.locator(".life-action", { hasText: "Practise Green Thumb (lv 2)" })).toBeVisible();

  // A real fight reports both ranks on the one ladder.
  await page.getByRole("tab", { name: "Fight", exact: true }).click();
  await page.locator(".life-action", { hasText: "Look for a real fight" }).click();
  await playOut(page);
  const report = page.getByRole("dialog");
  await expect(report).toContainText(/your rank (F|E|D|C|B|A|S|SS|SSS), theirs (F|E|D|C|B|A|S|SS|SSS)/);
  // Found in a run: the beaten bear's question came before the report of the fight. The report comes first.
  await report.getByRole("button", { name: "OK" }).click();
  await expect(page.locator(".life-choice-text")).toContainText("A giant bear gets up slowly, lowers its head");
});

test("towns have libraries to read in, shops and engravers, and travel changes where you are", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "World", exact: true }).click();
  await expect(page.locator(".life-map-place.here")).toContainText("Jade Gate City");
  await expect(page.locator(".life-map-place.unknown")).toContainText("Somewhere hidden");
  // A book already started is on top; reading it moves it on.
  const book = page.locator(".life-action", { hasText: "Living Library" }).first();
  await expect(book).toContainText("(68%)");
  await book.click();
  await expect(page.locator(".life-latest")).toContainText("Living Library");
  await expect(page.locator(".life-action", { hasText: "Living Library (68%)" })).toHaveCount(0);
  // Shelves fold away until opened.
  const shelf = page.locator(".life-shelf", { hasText: "Skill books" });
  await expect(shelf.locator(".life-action").first()).toBeHidden();
  await shelf.locator("summary").click();
  await expect(shelf.locator(".life-action").first()).toBeVisible();
  // The sample has 22 gold: the shop says what's missing.
  await expect(page.locator(".life-action", { hasText: "Buy Plain jade bead (25 gold)" })).toBeDisabled();
  await expect(page.locator(".life-action", { hasText: "Buy Plain jade bead (25 gold)" })).toHaveAttribute("title", "Needs 25 gold");

  await page.locator(".life-action", { hasText: "Go to Farm Village" }).click();
  await expect(page.locator(".life-latest")).toContainText("Farm Village");
  await expect(sheet(page).locator(".life-status")).toContainText("At Farm Village");
  await expect(page.locator(".life-map-place.here")).toContainText("Farm Village");
});

test("the Crossroads puts every world on one ladder, and the Codex explains it all", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Crossroads", exact: true }).click();
  await expect(page.locator(".life-cross .notice")).toContainText("Reach power 6 of 10 in your world");
  // Twelve ranks, and since 0.27 four past Beyond.
  await expect(page.locator(".life-ranks-key .life-rank")).toHaveCount(16);
  // Thirty champions, three per world, and you.
  await expect(page.locator(".life-ladder li")).toHaveCount(31);
  await expect(page.locator(".life-ladder li").first()).toContainText("The Veiled Sky-Judge");
  await expect(page.locator(".life-ladder li.you")).toContainText("Aoi Ishida");
  await expect(page.locator(".life-ladder li").first().getByRole("button", { name: "Challenge" })).toBeDisabled();

  await page.getByRole("tab", { name: "Codex", exact: true }).click();
  await expect(page.getByLabel("Search the Codex")).toHaveAttribute("placeholder", /Search [\d,]+ articles/);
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
  // Only the worlds the soul has opened can be chosen.
  await expect(page.getByText("4 of 10 worlds are open to your soul")).toBeVisible();
  await expect(page.getByRole("radio", { name: /Hero City/ })).toBeDisabled();
  await expect(page.locator(".life-world.locked")).toHaveCount(6);
  await page.getByRole("radio", { name: /The Tome Kingdom/ }).click();
  await expect(page.locator(".life-world-about")).toContainText("Mana");
  await page.locator("#life-origin").selectOption("null");
  await expect(page.locator(".life-unique")).toContainText("Null conditioning");
  await page.locator("#life-year").fill("500");
  await expect(page.getByText("Born in year 500 of 1000: the Age of Houses")).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Tomas");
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
  const tabs = page.getByRole("tablist", { name: "Life" }).getByRole("tab");
  const left = ["Story", "Skills", "Powers", "Soul", "People", "Codex", "Graveyard"];
  await expect(tabs).toHaveCount(left.length);
  for (const [i, name] of left.entries()) await expect(tabs.nth(i)).toHaveAccessibleName(name);
  await page.getByRole("tab", { name: "Graveyard", exact: true }).click();
  await expect(page.locator(".life-grave")).toHaveCount(4);
  await expect(page.locator(".life-grave").first()).toContainText("Aoi Ishida");
  await expect(page.locator(".life-grave").first()).toContainText("Buried just now");
  await expect(page.locator(".life-grave").first().locator(".life-rank")).toHaveCount(1);
  // Judged first: the next birth and the stall wait on the other side.
  await expect(death.getByRole("button", { name: /Be born again/ })).toHaveCount(0);
  await death.getByRole("button", { name: "Face the judge" }).click();
  await judgedThrough(page);
  await expect(death).toContainText(/Your soul carries: .+\(lv \d+\)/);
  await expect(death).toContainText(/Soul weight after this life: ×1\.\d\d/);
  await expect(page.locator(".toast, [role=status]").filter({ hasText: /Aoi's life earned \d+ legacy points/ }).first()).toBeVisible();
  await expect(death.locator(".life-shop")).toContainText(/You have \d+ legacy points/);
  // Only open worlds; the Era Compass and the Lineage Thread let you choose the year and family.
  await expect(death.getByLabel("World to be born in").locator("option", { hasText: "Hero City" })).toHaveCount(0);
  await death.getByLabel("World to be born in").selectOption("grimoire");
  await death.getByLabel("Year to be born in").fill("640");
  await death.getByRole("button", { name: "Be born again in The Tome Kingdom" }).click();
  await expect(sheet(page)).toContainText("age 0");
  await expect(page.locator(".page-head .sub")).toContainText("The Tome Kingdom");
  await expect(sheet(page)).toContainText("640,");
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

test("a brand-new soul chooses its first world, any of the ten, and is born in a spun year", async ({ page }) => {
  await open(page, "?life=new");
  await expect(page.getByRole("heading", { name: "Choose your soul's first world" })).toBeVisible();
  await expect(page.getByText("Lives that ended")).toHaveCount(0);
  await expect(page.locator(".life-world.locked")).toHaveCount(0);
  await expect(page.locator("#life-year")).toHaveCount(0);
  await expect(page.getByText("Your year is spun")).toBeVisible();
  await expect(page.locator("#life-origin")).toHaveCount(0);
  await page.getByRole("radio", { name: /Hero City/ }).click();
  await page.getByRole("button", { name: "Be born", exact: true }).click();
  await expect(sheet(page)).toContainText("age 0");
  await expect(page.locator(".page-head .sub")).toContainText("Hero City");
  // Its world is now open to the soul.
  await page.getByRole("tab", { name: "Soul", exact: true }).click();
  await expect(page.getByText("1 of 10 worlds open to your soul")).toBeVisible();
});

test("the Soul tab: karma, this timeline, the world map and the legacy", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Soul", exact: true }).click();
  await expect(page.locator(".life-karma")).toContainText("This life: +4 (Balanced). Your soul: +12");
  await expect(page.getByText("4 of 10 worlds open to your soul")).toBeVisible();
  await expect(page.locator(".life-map-node.kind-world.open")).toHaveCount(4);
  await expect(page.locator(".life-map-info")).toContainText("To Hero City: Beat a champion's echo at the Crossroads");
  await page.locator(".life-map-node", { hasText: "Grey City" }).hover();
  await expect(page.locator(".life-map-info")).toContainText("Grey City");
  await expect(page.locator(".life-legacy-sum")).toContainText("39 legacy points");
  await expect(page.locator(".life-legacy-sum")).toContainText("4 lives judged");
  await expect(page.locator(".life-legacy-sum")).toContainText("1 time-loop charge");
  // The road of ages on the Story tab.
  await page.getByRole("tab", { name: "Story", exact: true }).click();
  await expect(page.locator(".life-road .stop-now")).toContainText("17");
  await expect(page.locator(".life-road .stop-next")).toContainText("in 1 year");
});

test("the Gods tab: three pantheons from the old myths, favour, and what each god likes", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Gods", exact: true }).click();
  await expect(page.locator(".life-pantheon")).toHaveCount(3);
  await expect(page.locator(".life-god")).toHaveCount(18);
  for (const name of ["Zeus", "Hades", "Thor", "Odin", "Anubis", "Thoth"]) await expect(page.locator(".life-god", { hasText: name }).first()).toBeVisible();
  await expect(page.getByRole("meter", { name: "Favour with Freyja" })).toHaveAttribute("aria-valuenow", "30");
  await expect(page.locator(".life-god", { hasText: "Zeus" }).first()).toContainText("Grimoire: The Thunder Codex");
  // A god is the last fight: no challenge on its card until its people are beaten.
  await expect(page.getByRole("button", { name: "Challenge Zeus to the death" })).toHaveCount(0);
  await page.getByRole("tablist", { name: "Gods" }).getByRole("tab", { name: "Ascent" }).click();
  await expect(page.locator(".life-floor")).toHaveCount(6);
  await expect(page.locator(".life-host")).toHaveCount(18);
  // The sample life is 17 and the Crossroads isn't open to her: every floor is shut.
  await expect(page.getByRole("button", { name: "Face the Cinder Imp" })).toBeDisabled();
});

test("the Plain World start: who you were, how it ended, the gate's gift and the Voice's question", async ({ page }) => {
  await open(page, "?life=new");
  await page.getByRole("tab", { name: "From the Plain World" }).click();
  await page.getByLabel("Who you were").selectOption("boxer");
  await page.getByLabel("How it ended").selectOption("saved");
  await expect(page.getByText("Starting karma: 25.")).toBeVisible();
  await expect(page.getByRole("radiogroup", { name: "The gate's gift" }).getByRole("radio")).toHaveCount(3);
  const gift = (await page.getByRole("radiogroup", { name: "The gate's gift" }).getByRole("radio").nth(1).locator("strong").textContent())!;
  await page.getByRole("radiogroup", { name: "The gate's gift" }).getByRole("radio").nth(1).click();
  await page.getByLabel("The Voice asks: which power system do you want to start with?").selectOption("lantern");
  await page.getByRole("button", { name: "Step through the gate" }).click();
  await expect(sheet(page)).toContainText("age 0");
  await expect(page.locator(".page-head .sub")).toContainText("The Lantern Era");
  await page.getByRole("tab", { name: "Skills", exact: true }).click();
  await expect(page.locator(".life-main")).toContainText("Otherworld Memory");
  await expect(page.locator(".life-main")).toContainText(gift);
});

test("everyone spins: nine slots, three free re-spins, and the birth is exactly the spin", async ({ page }) => {
  await open(page, "?life=new");
  await expect(page.getByRole("tab", { name: "Spin and be born" })).toHaveAttribute("aria-selected", "true");
  // No god mode without admin mode.
  await expect(page.getByRole("tab", { name: "God mode (admin)" })).toHaveCount(0);
  await page.getByRole("radio", { name: /The Tome Kingdom/ }).click();
  const spin = page.getByLabel("Your spin");
  await expect(spin.locator(".life-slot")).toHaveCount(9);
  await expect(spin.locator(".life-slot", { hasText: "Talent" })).toContainText(/×\d\.\d\d/);
  await expect(spin.locator(".life-slot", { hasText: "Soul affinity" })).toContainText(/\d+ of 72/);
  await expect(spin).toContainText("3 of 3 re-spins left");
  const name = spin.locator(".life-slot", { hasText: "Family name" }).locator(".life-slot-value");
  const gift = spin.locator(".life-slot", { hasText: "Birth gift" }).locator(".life-slot-value");
  await spin.getByRole("button", { name: "Spin family name again" }).click();
  await expect(spin).toContainText("2 of 3 re-spins left");
  await spin.getByRole("button", { name: "Spin birth gift again" }).click();
  await spin.getByRole("button", { name: "Spin elements again" }).click();
  await expect(spin).toContainText("0 of 3 re-spins left");
  await expect(spin.getByRole("button", { name: /again$/ }).first()).toBeDisabled();
  await expect(spin).toContainText("this is the life you were dealt");
  const family = (await name.textContent())!;
  const born = (await gift.textContent())!;
  await page.getByRole("button", { name: "Be born", exact: true }).click();
  await expect(sheet(page)).toContainText("age 0");
  await expect(sheet(page).locator("h2")).toContainText(family);
  if (born !== "None") {
    await page.getByRole("tab", { name: "Skills", exact: true }).click();
    await expect(page.locator(".life-main")).toContainText(born);
  }
  // The spun elements are the life's own.
  await page.getByRole("tab", { name: "Train", exact: true }).click();
  await expect(page.getByLabel("Elements").locator(".life-elem")).toHaveCount(12);
});

test("god mode, for an admin: pick every slot and abilities with no points", async ({ page }) => {
  await open(page, "?life=new");
  // Unlock admin mode in the app (the preview's owner password), then come back.
  await page.getByRole("navigation").getByRole("button", { name: "Admin", exact: true }).click();
  await page.getByRole("tab", { name: "Admin mode" }).click();
  await page.getByPlaceholder("Admin password").fill("owner-demo-1");
  await page.getByRole("button", { name: "Unlock" }).click();
  await page.getByRole("navigation").getByRole("button", { name: "Life", exact: true }).click();
  await page.getByRole("tab", { name: "God mode (admin)" }).click();
  await page.getByRole("radio", { name: /The Tome Kingdom/ }).click();
  const god = page.getByLabel("God mode");
  await god.locator("#god-year").fill("500");
  await god.locator("#god-origin").selectOption("null");
  await god.locator("#god-family").fill("Starfall");
  await god.getByLabel("Fire affinity").fill("600");
  await expect(god).toContainText("Fire 600 Sovereign");
  const picks = page.locator(".life-custom-pick:not(:disabled)");
  for (let i = 0; i < 8; i++) await picks.nth(i).click();
  await expect(page.getByText("Abilities: 8 of 12")).toBeVisible();
  const chosen = (await page.locator(".life-custom-pick.on strong").first().textContent())!;
  await page.getByRole("button", { name: "Be born (god mode)" }).click();
  await expect(sheet(page)).toContainText("age 0");
  await expect(sheet(page)).toContainText("Null-born");
  await expect(sheet(page)).toContainText("500, the Age of Houses");
  await expect(sheet(page).locator("h2")).toContainText("Starfall");
  await expect(page.locator(".life-year-block").first()).toContainText(`You chose this life in god mode: ${chosen}`);
  await page.getByRole("tab", { name: "Train", exact: true }).click();
  await expect(page.getByLabel("Elements").locator(".life-elem.lead")).toContainText("Fire 600");
  // Still an admin: god mode is there for the next life too.
  await page.getByRole("button", { name: "New life" }).first().click();
  await page.getByRole("button", { name: "End this life" }).click();
  await expect(page.getByRole("tab", { name: "God mode (admin)" })).toBeVisible();
});

test("v0.25.1: an admin re-spins without limit, and God's hand reaches into a life", async ({ page }) => {
  await open(page, "?life=new");
  // Not an admin: three re-spins, and no God's hand.
  await expect(page.getByLabel("3 re-spins left")).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Admin", exact: true }).click();
  await page.getByRole("tab", { name: "Admin mode" }).click();
  await page.getByPlaceholder("Admin password").fill("owner-demo-1");
  await page.getByRole("button", { name: "Unlock" }).click();
  await page.getByRole("navigation").getByRole("button", { name: "Life", exact: true }).click();
  // Unlimited re-spins: spin the family five times, and it's still ∞.
  const spin = page.getByLabel("Your spin");
  await expect(spin.getByLabel("Unlimited re-spins (admin)")).toHaveText("∞");
  await expect(spin).toContainText("spin any slot as often as you like");
  for (let i = 0; i < 5; i++) await spin.getByRole("button", { name: "Spin family again" }).click();
  await expect(spin.getByRole("button", { name: "Spin family again" })).toBeEnabled();
  await expect(spin.getByLabel("Unlimited re-spins (admin)")).toHaveText("∞");
  await page.getByRole("button", { name: /^Be born/ }).click();
  await expect(sheet(page)).toContainText("age 0");

  // God's hand, in the life.
  const hand = page.getByLabel("God's hand");
  await expect(hand).toContainText("Admin mode");
  const money = async () => Number(((await sheet(page).locator("dt", { hasText: "Money" }).locator("xpath=following-sibling::dd[1]").textContent()) ?? "0").replace(/[^\d]/g, ""));
  await hand.getByRole("button", { name: "+1,000 money" }).click();
  await expect(page.locator(".life-latest")).toContainText("God's hand: a thousand more money");
  await expect(hand).toContainText("used 1 time on this life");
  await hand.getByRole("button", { name: "Heal" }).click();
  await expect(meter(page, "Health")).toHaveAttribute("aria-valuenow", "100");
  await hand.getByRole("button", { name: "Show hidden places" }).click();
  await expect(hand).toContainText("used 3 times on this life");
  expect(await money()).toBeGreaterThanOrEqual(1000);

  // Locked again: the hand is gone.
  await page.getByRole("navigation").getByRole("button", { name: "Admin", exact: true }).click();
  await page.getByRole("tab", { name: "Admin mode" }).click();
  await page.getByRole("main").getByRole("button", { name: "Lock", exact: true }).click();
  await page.getByRole("navigation").getByRole("button", { name: "Life", exact: true }).click();
  await expect(page.getByLabel("God's hand")).toHaveCount(0);
});

test("v0.25.1: the Codex lists every family of a world, with the clans and their arts", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Codex", exact: true }).click();
  await page.getByLabel("Codex section").selectOption("Clans");
  await expect(page.locator(".life-codex > .faint").first()).toContainText(/^10 of \d+ articles\.$/);
  await page.getByLabel("Search the Codex").fill("thunder drum");
  const tenka = page.locator(".life-codex-entry", { hasText: "Families of Tenka" }).first();
  await expect(tenka).toContainText("Thunder Drum clan");
  await expect(tenka).toContainText("a great clan");
  await expect(tenka).toContainText("Art: The Inner Drum");
});

test("the time loop: spend a charge to wake at an earlier age of the life that just ended", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  await liveToTheEnd(page);
  const death = page.locator(".life-death");
  const back = death.locator(".life-loop .btn").first();
  const label = (await back.textContent())!;
  const age = Number(label.replace(/\D+/g, ""));
  await back.click();
  await expect(sheet(page)).toContainText(`age ${age}`);
  await expect(page.locator(".life-death")).toHaveCount(0);
  await page.getByRole("tab", { name: "Soul", exact: true }).click();
  await expect(page.locator(".life-legacy-sum")).toContainText("0 time-loop charges");
});

test("v0.21: points by age with numbers, social points apart, the family name's rarity, and the Codex's folders and history", async ({ page }) => {
  await open(page);
  // At 17: four action points and three social points (four with Open Door), each shown as a number.
  await expect(dock(page).getByLabel("Action points: 4 of 4 left this year")).toBeVisible();
  await expect(dock(page).getByLabel("Social points: 4 of 4 left this year")).toContainText("4 / 4");
  await expect(sheet(page).locator(".life-name-rarity")).toHaveText("Common name");
  // Time with someone costs a social point, not an action point.
  await page.getByRole("tab", { name: "People", exact: true }).click();
  await page.locator(".life-person", { hasText: "Yuzu" }).getByRole("button", { name: "Time", exact: true }).click();
  await expect(page.locator(".life-latest")).toContainText("Yuzu");
  await expect(dock(page).getByLabel("Social points: 3 of 4 left this year")).toBeVisible();
  await expect(dock(page).getByLabel("Action points: 4 of 4 left this year")).toBeVisible();

  // The Codex opens on its folders; back and forward step through where you've been.
  await page.getByRole("tab", { name: "Codex", exact: true }).click();
  const folders = page.getByRole("navigation", { name: "Codex folders" });
  await expect(folders.getByRole("button", { name: /^Names/ })).toBeVisible();
  await folders.getByRole("button", { name: /^Questions/ }).click();
  await expect(page.locator(".life-codex-entry", { hasText: "How do you judge whether someone is strong?" })).toBeVisible();
  await page.locator(".life-codex-entry", { hasText: "Why did they hit first?" }).locator("summary").click();
  await page.locator(".life-codex-entry", { hasText: "Why did they hit first?" }).getByRole("button", { name: "Open article" }).click();
  await expect(page.getByRole("article", { name: "Why did they hit first?" })).toBeVisible();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("article")).toHaveCount(0);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(folders).toBeVisible();
  await page.getByRole("button", { name: "Forward", exact: true }).click();
  await page.getByRole("button", { name: "Forward", exact: true }).click();
  await expect(page.getByRole("article", { name: "Why did they hit first?" })).toBeVisible();
  // Saved articles have their own folder.
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Codex section").selectOption("Saved");
  await expect(page.locator(".life-codex-entry", { hasText: "Why did they hit first?" })).toBeVisible();
});

test("v0.22: Breaches wait behind the seams of the world, followers need a name, and the Codex explains teachers", async ({ page }) => {
  await open(page);
  // The sample has never seen the world's rules bend, so the seams stay shut.
  await page.getByRole("tab", { name: "Skills", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Breach", exact: true })).toBeVisible();
  const seams = page.locator(".life-action", { hasText: "Study the seams of the world (0%)" });
  await expect(seams).toBeDisabled();
  await expect(seams).toHaveAttribute("title", /haven't seen the world's rules bend/);
  // Nobody has heard of the sample yet, so nobody asks to follow her.
  await page.getByRole("tab", { name: "People", exact: true }).click();
  const recruit = page.locator(".life-action", { hasText: "Take on a follower" });
  await expect(recruit).toBeDisabled();
  await expect(recruit).toHaveAttribute("title", "Nobody's heard of you yet (needs renown 15)");
  // The Codex has 0.22 in What's new and answers the new questions.
  await page.getByRole("tab", { name: "Codex", exact: true }).click();
  const folders = page.getByRole("navigation", { name: "Codex folders" });
  await folders.getByRole("button", { name: /^What's new/ }).click();
  await expect(page.locator(".life-codex-entry", { hasText: "0.22: teachers, Breaches and your team" })).toBeVisible();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await folders.getByRole("button", { name: /^Questions/ }).click();
  for (const q of ["Why won't my skill grow?", "What is a Breach?", "How do I get followers?", "Can I unmake a world?", "How do I get more points or train faster?"])
    await expect(page.locator(".life-codex-entry", { hasText: q })).toBeVisible();
});

// ---------------------------------------------------------------- v0.24

test("v0.24: Age +1 year stays in reach at the bottom of a long tab, and Details shows what actions do", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Train", exact: true }).click();
  await expect(page.locator(".life-action", { hasText: "Train your body" }).locator(".life-action-blurb")).toBeHidden();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.locator(".life-action").last()).toBeInViewport();
  const age = dock(page).getByRole("button", { name: "Age +1 year" });
  await expect(age).toBeInViewport();
  await age.click();
  await clearModals(page);
  await expect(dock(page).locator(".life-dock-age b")).toHaveText("18");
  // Names only by default; Details shows what each action does, and is remembered.
  await dock(page).getByLabel("Details").check();
  await expect(page.locator(".life-action", { hasText: "Train your body" }).locator(".life-action-blurb")).toBeVisible();
  await page.reload();
  await page.getByRole("navigation").getByRole("button", { name: "Life", exact: true }).click();
  await expect(dock(page).getByLabel("Details")).toBeChecked();
});

test("v0.24: the ascent: beat the Cinder Imp, learn its spell, and the next floor opens", async ({ page }) => {
  await open(page, "?life=climb");
  await page.getByRole("tab", { name: "Gods", exact: true }).click();
  const views = page.getByRole("tablist", { name: "Gods" });
  await views.getByRole("tab", { name: "Ascent" }).click();
  await expect(page.getByRole("button", { name: "Face the Brand Fiend" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Face the Brand Fiend" })).toHaveAttribute("title", /Beat .* first/);
  await page.getByRole("button", { name: "Face the Cinder Imp" }).click();
  await playOut(page);
  await expect(page.locator(".life-latest")).toContainText("You beat the Cinder Imp in the hells. You learned its spell: Ember Spit.");
  await clearModals(page);
  await expect(page.locator(".life-being", { hasText: "Cinder Imp" })).toHaveClass(/done/);
  await expect(page.getByRole("button", { name: "Face the Brand Fiend" })).not.toHaveAttribute("title", /Beat .* first/);
  await views.getByRole("tab", { name: "Spellbook" }).click();
  await expect(page.locator(".life-spell", { hasText: "Ember Spit" })).toContainText("A blow worth 1.3× yours. 6 breath");
  // Realms: the hells didn't invite her, and she can ask.
  await views.getByRole("tab", { name: "Realms" }).click();
  await expect(page.locator(".life-realm", { hasText: "The hells" })).toContainText("Uninvited");
  await expect(page.getByRole("button", { name: "Ask leave to enter The hells" })).toBeEnabled();
});

test("v0.24: a trade with ranks: the miner works a seam, and a new trade starts as an apprentice", async ({ page }) => {
  await open(page, "?life=climb");
  await page.getByRole("tab", { name: "Path", exact: true }).click();
  const jobs = page.locator(".life-jobs");
  await expect(jobs).toContainText("Adept Miner");
  await expect(jobs).toContainText("Ore 6 · star-iron 1");
  // The wage says what it's paid in.
  await expect(jobs.locator(".life-job-now")).toContainText(/\d+ [A-Za-z][\w -]* a year/);
  await jobs.getByRole("button", { name: "Work a seam" }).click();
  await clearModals(page);
  await expect(dock(page).getByLabel("Action points: 3 of 4 left this year")).toBeVisible();
  await expect(page.getByRole("meter", { name: "Miner skill" })).not.toHaveAttribute("aria-valuenow", "55");
  await jobs.getByRole("button", { name: "Become a smith" }).click();
  await expect(jobs).toContainText("Apprentice Smith");
  // What she learned as a miner stays.
  await expect(jobs.getByRole("button", { name: "Become a miner" })).toContainText("Adept");
});

test("v0.24: breaking into a world uninvited makes you an intruder until its will accepts you", async ({ page }) => {
  await open(page, "?life=climb");
  await page.getByRole("tab", { name: "Crossroads", exact: true }).click();
  const row = page.locator(".life-walls li", { hasText: "The Hidden Valleys" });
  await expect(row).toContainText("The Old Roots · you'd be an intruder");
  await expect(row.getByRole("button", { name: "Ask The Old Roots for leave" })).toBeEnabled();
  await row.getByRole("button", { name: "Break through into The Hidden Valleys" }).click();
  await clearModals(page);
  await expect(page.locator(".life-latest")).toContainText("The Old Roots");
  await expect(sheet(page)).toContainText("Intruder (The Old Roots, 0/10)");
  const banner = page.locator(".life-intruder").first();
  await expect(banner).toContainText("Intruder · The Old Roots");
  await expect(banner.getByRole("meter", { name: "Acceptance" })).toHaveAttribute("aria-valuenow", "0");
});

test("v0.24: the Codex has the ascent, every spell, the trades and what the new peoples are good at", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Codex", exact: true }).click();
  const folders = page.getByRole("navigation", { name: "Codex folders" });
  for (const f of ["Ascent", "Spells", "Jobs"]) await expect(folders.getByRole("button", { name: new RegExp(`^${f}`) })).toBeVisible();
  await folders.getByRole("button", { name: /^What's new/ }).click();
  await expect(page.locator(".life-codex-entry", { hasText: "0.24: the ascent, the peoples of the old stories, and work" })).toBeVisible();
  await page.getByLabel("Codex section").selectOption("All");
  const search = page.getByLabel("Search the Codex");
  await search.fill("Miner 60% faster");
  await expect(page.locator(".life-codex-entry", { hasText: "Dwarves" }).first()).toContainText("no cave-in ever catches them");
  await search.fill("Lord of the Deep Seams");
  await expect(page.locator(".life-codex-entry", { hasText: "Miner" }).first()).toContainText("Apprentice (0), Journeyman (20), Adept (50), Master (100), Grandmaster (180)");
  await search.fill("Thunderbolt");
  await expect(page.locator(".life-codex-entry", { hasText: "Zeus's grimoire" }).first()).toContainText("breath");
});

test("v0.25: the Undying tab: five roads up the mountain, who teaches the seal arts, soul affinity and the wardens", async ({ page }) => {
  await open(page, "?life=undying");
  await page.getByRole("tab", { name: "Undying", exact: true }).click();
  const tab = page.locator(".life-undying");
  await expect(tab.locator(".life-mountain")).toBeVisible();
  for (const r of ["Blood road", "Spirit road", "Vessel road", "Hidden road", "Pact road"]) await expect(tab.getByRole("listitem").filter({ hasText: r })).toBeVisible();
  // Breaking the old taboos brings the wardens: taboo 4 is two at once.
  const wardens = tab.getByRole("complementary", { name: "The wardens" });
  await expect(wardens).toContainText("Taboo 4.");
  await expect(wardens).toContainText("The Heaven's Ledger know what you've done: two of them at once, a 24% chance each year");
  // Nothing learns itself: the seal master, the books, then practice.
  const ways = tab.getByRole("list", { name: "Ways to learn the seal arts" });
  await expect(ways).toContainText("Grandmother Sora, the talisman-maker, in Jade Gate City · to 100");
  await expect(ways).toContainText("any library · to 60");
  // Soul affinity sets the odds of every undying art.
  const soul = tab.getByRole("region", { name: "Soul affinity" });
  await expect(soul.getByRole("meter", { name: /^Soul affinity \d+ of 100, (Thin|Common|Clear|Deep|Heaven-touched)$/ })).toBeVisible();
  await expect(soul).toContainText("Learn to move a soul");
  await expect(soul).toContainText("Each failed try makes the next a little likelier");
  // Moving a soul comes from a beaten demon or the forbidden pages, and its chance is on the action.
  await tab.getByRole("listitem").filter({ hasText: "Vessel road" }).click();
  const card = tab.locator(".life-road-card");
  await expect(card).toContainText("the forbidden pages in your world's hidden library");
  await expect(card.getByRole("button", { name: /Read the forbidden pages on moving a soul/ })).toBeVisible();
});

test("v0.25: a death with a grudge can linger as a Grudgebound, and the spirit plays on", async ({ page }) => {
  await open(page, "?life=grudge");
  const linger = page.getByRole("region", { name: "Linger" });
  await expect(linger).toContainText("Linger as a Grudgebound");
  await linger.getByRole("button", { name: "Linger" }).click();
  await clearModals(page);
  await expect(page.getByRole("tab", { name: "Undying", exact: true })).toHaveAttribute("aria-selected", "true");
  const spirit = page.getByRole("region", { name: "Grudgebound" });
  await expect(spirit).toContainText("Wisp");
  await expect(spirit.getByRole("meter", { name: "Dread" })).toBeVisible();
  await expect(sheet(page)).toContainText("Grudgebound since age");
  // A spirit has no seal arts or soul card: it haunts.
  await expect(page.getByRole("region", { name: "Soul affinity" })).toHaveCount(0);
});

test("v0.26: the Growth card multiplies, the World tab shows the world's time, story, arts and rivals", async ({ page }) => {
  await open(page);
  const growth = sheet(page).getByRole("region", { name: "Growth" });
  await expect(growth).toContainText(/×\d+\.\d\d/);
  // People, breakthroughs, brink, form, arts and (since 0.27) battle.
  await expect(growth.locator(".life-growth-stack li")).toHaveCount(6);
  // Found in a screenshot: six parts in one row cut the labels off ("Surges (").
  const clipped = await growth.locator(".life-growth-stack li").evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
  expect(clipped).toEqual([]);
  await expect(growth.getByRole("meter", { name: "Next breakthrough" })).toBeVisible();
  await expect(growth).toContainText(/You sense [\d,]+ m around you/);
  // The 30-point cap is said where the points are.
  await expect(dock(page).locator(".life-time").first()).toHaveAttribute("title", /Never more than 30 a year/);

  await page.getByRole("tab", { name: "World", exact: true }).click();
  const ways = page.getByRole("region", { name: "This world's ways" });
  await expect(ways).toContainText("Steady years");
  await expect(ways).toContainText("The Heaven Cup");
  await expect(ways.locator(".life-ways-arts li")).toHaveCount(3);
  await expect(ways).toContainText("Heaven-Splitting Ki");
  await expect(page.locator(".life-world-tab")).toContainText("Masters of this world's arts");
  await expect(page.locator(".life-action", { hasText: "Seek a master of Ki Sight" })).toBeVisible();

  // The Codex has the new folders, and 0.26 is the newest.
  await page.getByRole("tab", { name: "Codex", exact: true }).click();
  const folders = page.getByRole("navigation", { name: "Codex folders" });
  await expect(folders.getByRole("button", { name: /^Growth/ })).toBeVisible();
  await folders.getByRole("button", { name: /^Ways/ }).click();
  await expect(page.locator(".life-codex")).toContainText("Rivals");
});

test("v0.26: a rival you can read shows their power on the world's own scale, beside yours", async ({ page }) => {
  // Found in a screenshot: "Power 664" sat under "6,290 universal power", as if the rival were ten times weaker.
  await open(page);
  // This life's road to its rival was laid with fights that play out at once: switch turn by turn off.
  await page.getByRole("tab", { name: "Fight", exact: true }).click();
  await page.getByRole("checkbox", { name: "Fight turn by turn" }).uncheck();
  await expect(page.getByRole("checkbox", { name: "Fight turn by turn" })).not.toBeChecked();
  const age = async () => Number((await dock(page).innerText()).match(/(\d+)\s*y\s/)?.[1] ?? 0);
  for (let i = 0; i < 80 && (await age()) < 35; i++) {
    if (await page.locator(".life-battle").isVisible()) {
      await clearModals(page);
      continue;
    }
    const modal = page.locator(".modal-backdrop");
    if (await modal.count()) {
      await modal.locator("button").first().click();
      continue;
    }
    const five = dock(page).getByRole("button", { name: /\+5 years/i });
    if (await five.isEnabled()) await five.click();
    else await dock(page).getByRole("button", { name: /age \+1 year/i }).click();
  }
  if (await page.locator(".modal-backdrop").count()) await page.locator(".modal-backdrop button").first().click();
  await page.getByRole("tab", { name: "World", exact: true }).click();
  const rival = page.getByRole("region", { name: "This world's ways" }).locator(".life-ways-rival").first();
  await expect(rival).toContainText(/Power [\d,]+ here · yours [\d,]+/);
});

test("v0.26: god mode picks talent, an inborn art and soul affinity, and the life is born with them", async ({ page }) => {
  await open(page, "?life=new");
  await page.getByRole("navigation").getByRole("button", { name: "Admin", exact: true }).click();
  await page.getByRole("tab", { name: "Admin mode" }).click();
  await page.getByPlaceholder("Admin password").fill("owner-demo-1");
  await page.getByRole("button", { name: "Unlock" }).click();
  await page.getByRole("navigation").getByRole("button", { name: "Life", exact: true }).click();
  await page.getByRole("tab", { name: "God mode (admin)" }).click();
  await page.getByRole("radio", { name: /Tenka/ }).click();
  const god = page.getByLabel("God mode");
  await god.locator("#god-talent").selectOption("200");
  await god.locator("#god-art").selectOption("art-tenka-sight");
  await god.locator("#god-soul").fill("70");
  await expect(god).toContainText("Soul affinity 70");
  await page.getByRole("button", { name: "Be born (god mode)" }).click();
  await expect(sheet(page)).toContainText("age 0");
  await expect(sheet(page).getByRole("region", { name: "Growth" })).toContainText("Rare talent");
  await page.getByRole("tab", { name: "Skills", exact: true }).click();
  await expect(page.locator(".life-main")).toContainText("Ki Sight");
});

test("v0.27: a real fight waits for your moves: a bear fights like a bear, the log opens with a line, and Auto plays it out", async ({ page }) => {
  await open(page, "?life=battle");
  const battle = page.getByRole("dialog", { name: "Fight: a giant bear" });
  await expect(battle).toBeVisible();
  await expect(battle).toContainText("turn 0 of 12");
  // Found in a screenshot: the log box sat empty before the first move.
  await expect(battle.locator(".life-bt-log li")).toHaveText(["You face each other. Pick your first move."]);
  // The moves you carry, then the basics; a two-character seal stays on one line.
  const moves = battle.locator(".life-bt-moves .life-bt-move");
  await expect(moves.filter({ hasText: "Ki sphere" })).toBeVisible();
  await expect(moves.filter({ hasText: "Read them" })).toBeVisible();
  const seal = moves.filter({ hasText: "Heavy blow" }).locator(".life-bt-move-jp");
  await expect(seal).toHaveText("重撃");
  const box = await seal.boundingBox();
  expect(box && box.height < 30 && box.width > box.height).toBeTruthy();
  // One turn: you strike, it answers.
  await moves.filter({ hasText: "Strike" }).click();
  await expect(battle).toContainText("turn 1 of 12");
  await expect(battle.locator(".life-bt-log")).toContainText("You use Strike on a giant bear");
  // Found in a screenshot: the bear used a ki technique. Animals fight with tooth, claw and hide.
  await expect(battle.locator(".life-bt-log")).toContainText(/A giant bear uses (Maul|Gnash|Iron hide|Heavy blow|Gather yourself)/);
  await expect(battle.locator(".life-bt-log")).not.toContainText(/A giant bear uses (Ki|Inner)/);
  // Auto plays the rest out, and the report says how it ended before the rounds.
  await battle.getByRole("button", { name: /^Auto/ }).click();
  await expect(page.locator(".life-bt-moves")).toHaveCount(0);
  const report = page.getByRole("dialog", { name: "Fight: a giant bear" });
  await expect(report.locator(".life-outcome")).toBeVisible();
  await expect(report.locator(".life-outcome")).toHaveText(/\S/);
  const outcomeY = (await report.locator(".life-outcome").boundingBox())?.y ?? 1e9;
  const roundsY = (await report.locator(".life-rounds").boundingBox())?.y ?? 0;
  expect(outcomeY).toBeLessThan(roundsY);
  // Found in the report: the bear used Energy blast, and "Their power" listed ki. A bear is a beast.
  await expect(report.locator(".life-rounds")).not.toContainText(/A giant bear uses (Ki|Inner|Energy)/);
  await expect(report).toContainText("Their power: beast");
  await expect(report).not.toContainText(/Their power: [^.]*\bki\b/);
});

test("v0.27: the Fight tab: the moves you carry into a fight, their mastery, and turn by turn on or off", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Fight", exact: true }).click();
  const moves = page.getByRole("region", { name: "Moves" });
  await expect(moves).toContainText("2/4 carried");
  await expect(moves).toContainText("Mastery 1");
  // Put one down, and the count follows; pick it up again.
  const first = moves.locator(".life-moves-toggle").first();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await first.click();
  await expect(moves).toContainText("1/4 carried");
  await expect(first).toHaveAttribute("aria-pressed", "false");
  await first.click();
  await expect(moves).toContainText("2/4 carried");
  // Every life fights turn by turn unless you switch it off.
  const manual = moves.getByRole("checkbox", { name: "Fight turn by turn" });
  await expect(manual).toBeChecked();
  await manual.uncheck();
  await expect(manual).not.toBeChecked();
  // Switched off, a real fight plays out at once and reports.
  await page.locator(".life-action", { hasText: "Look for a real fight" }).click();
  await expect(page.locator(".life-bt-moves")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toContainText(/your rank (F|E|D|C|B|A|S|SS|SSS), theirs/);
});

test("v0.27: the Map tab: the world's places and roads, a mission office with ranks, and the worlds by power", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Map", exact: true }).click();
  const map = page.getByRole("img", { name: "Map of Tenka, Under-Heaven" });
  await expect(map).toBeVisible();
  // Found in a screenshot: an older style shrank the map to a corner of its box.
  const box = await map.boundingBox();
  expect(box && box.width > 300).toBeTruthy();
  await expect(map.getByRole("button", { name: "Jade Gate City (you're here)" })).toBeVisible();
  await map.getByRole("button", { name: "Bamboo Rise" }).click();
  await expect(page.locator(".life-atlas-side")).toContainText("Bamboo Rise");
  // Found in a screenshot: a clicked spot got the browser's white focus box.
  await expect(map.getByRole("button", { name: "Bamboo Rise" })).toHaveCSS("outline-style", "none");

  const office = page.getByRole("region", { name: "Mission office" });
  await expect(office).toContainText("The Martial Union Board");
  await expect(office).toContainText("Rank F Fighter · 0 points · 0 done, 0 failed · rank E trial at 20");
  await expect(office.getByRole("button", { name: /Rank trial/ })).toBeDisabled();
  const mission = office.locator("li", { hasText: "Hunt down a desert bandit" });
  await mission.getByRole("button", { name: "Take" }).click();
  await clearModals(page);
  await expect(office).toContainText(/(1 done, 0 failed|0 done, 1 failed)/);
  // A mission counts once a year: it stays on the board, done.
  await expect(office.locator("li", { hasText: "Hunt down a desert bandit" }).getByRole("button", { name: "Done" })).toBeDisabled();

  const ranking = page.getByRole("region", { name: "Worlds by power" });
  await expect(ranking.locator("li")).toHaveCount(16);
  await expect(ranking.locator("li").first()).toContainText("The Margin");
  await expect(ranking).toContainText("Tenka, Under-Heaven");
});

test("v0.27: the Far Reaches lie past the gods, and the Codex has a Fights folder", async ({ page }) => {
  await open(page, "?life=climb");
  await page.getByRole("tab", { name: "Crossroads", exact: true }).click();
  const far = page.getByRole("region", { name: "The Far Reaches" });
  await expect(far.locator(".life-far-realms > li")).toHaveCount(6);
  await expect(far.locator(".life-far-realms > li").first()).toContainText("Hourglass Harbour");
  await expect(far.locator(".life-far-realms > li").first()).toContainText("from 20,000");

  await page.getByRole("tab", { name: "Codex", exact: true }).click();
  const folders = page.getByRole("navigation", { name: "Codex folders" });
  await folders.getByRole("button", { name: /^Fights/ }).click();
  for (const title of ["Fights turn by turn", "Moves", "Mission offices", "The map", "The Far Reaches"]) {
    await expect(page.locator(".life-codex-entry", { hasText: title }).first()).toBeVisible();
  }
});
