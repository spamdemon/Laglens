// v0.18 Kakusei Life, against the browser preview (src/life/demo.ts): the
// sample life, training, the tabs, a choice, starting a new life in a chosen
// world and year, living to the end, and the graveyard. v0.19: skills, the
// body, towns and libraries, the Crossroads and its one ladder, the Codex.
// v0.20: worlds that open one by one, the Soul and Gods tabs, judgment, the
// stall, the time loop, the Plain World and custom starts.
import { expect, test, type Page } from "@playwright/test";
import { codeOf } from "../src/life/en";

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

/** Since 0.28 looking for a fight asks how you go in: goes straight in (a fight, a formal duel, or the nearest thing). */
async function goIn(page: Page) {
  const enc = page.getByRole("dialog", { name: /^Encounter: / });
  await expect(enc).toBeVisible();
  for (const name of [/^Fight$/, /^Make it a formal duel$/, /^Get close unseen/, /^Cut them off/, /^Scout ahead first$/, /^Draw them onto/]) {
    const b = enc.getByRole("button", { name });
    if (await b.count()) return b.click();
  }
  await enc.getByRole("button").first().click();
}

/** Plays out fights (Auto), leaves the spoils, answers questions and closes fight reports until none is showing. */
async function clearModals(page: Page) {
  for (let i = 0; i < 12; i++) {
    const battle = page.locator(".life-battle:has(.life-bt-moves)");
    if (await battle.isVisible()) await battle.getByRole("button", { name: /^Auto/ }).click();
    else if (await page.getByRole("dialog", { name: "After the fight" }).isVisible()) await page.getByRole("dialog", { name: "After the fight" }).getByRole("button", { name: /^Leave/ }).click();
    else if (await page.getByRole("dialog", { name: /^Encounter: / }).isVisible()) await goIn(page);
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
  // Since 0.34 a skill is one row with Practise beside it; what it does is folded until you open it.
  const card = page.locator(".life-skill", { hasText: "Green Thumb" });
  await expect(card).toContainText("Common");
  await expect(card).toContainText("lv 1/10");
  await expect(card).not.toContainText("Fight:");
  const toggle = card.locator(".life-skill-toggle");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(card).toContainText("Fight:");
  await expect(card).toContainText("Life:");
  await expect(card).toContainText("Catch:");
  // A pace skill says what it does for your time.
  const door = page.locator(".life-skill.rar-uncommon", { hasText: "Open Door" });
  await expect(door).toBeVisible();
  await door.locator(".life-skill-toggle").click();
  await expect(door.locator(".life-skill-line.pace")).toHaveText("Pace: +1 social point a year");
  // Fusions it's halfway to, and the gift of its people.
  await expect(page.locator(".life-leads")).toContainText("Good Memory + Battle Focus → Living Library");
  await expect(page.locator(".life-skill", { hasText: "Human Spark" })).toContainText("Race gift");
  await expect(page.locator(".life-gear")).toContainText("Rune of Swiftness");
  // The family name's gift, there from birth.
  await expect(page.locator(".life-skill", { hasText: "Strong Backs" })).toContainText("Common");

  // The sample is close to the next level: one practice, from the skill's own row, gets there and starts the bar again.
  await expect(card.getByRole("meter")).toHaveAttribute("aria-valuenow", "33");
  await card.getByRole("button", { name: "Practise Green Thumb (lv 1)" }).click();
  await expect(page.locator(".life-latest")).toContainText("Green Thumb");
  await expect(card).toContainText("lv 2/10");
  await expect(card.getByRole("button", { name: "Practise Green Thumb (lv 2)" })).toBeVisible();

  // A real fight reports both ranks on the one ladder.
  await page.getByRole("tab", { name: "Fight", exact: true }).click();
  await page.locator(".life-action", { hasText: "Look for a real fight" }).click();
  await goIn(page);
  await playOut(page);
  const report = page.getByRole("dialog");
  await expect(report).toContainText(/your rank (F|E|D|C|B|A|S|SS|SSS), theirs (F|E|D|C|B|A|S|SS|SSS)/);
  await report.getByRole("button", { name: "OK" }).click();
});

test("towns have libraries to read in, shops and engravers, and travel changes where you are", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "World", exact: true }).click();
  await expect(page.locator(".life-map-place.here")).toContainText("Jade Gate City");
  await expect(page.locator(".life-map-place.unknown")).toContainText("Somewhere hidden");
  // A book already started is on top; reading it moves it on.
  const book = page.locator(".life-action", { hasText: "Field Medic" }).first();
  await expect(book).toContainText("(35%)");
  await book.click();
  await expect(page.locator(".life-latest")).toContainText("Field Medic");
  await expect(page.locator(".life-action", { hasText: "Field Medic (35%)" })).toHaveCount(0);
  // Shelves fold away until opened.
  const shelf = page.locator(".life-shelf", { hasText: "Skill books" });
  await expect(shelf.locator(".life-action").first()).toBeHidden();
  await shelf.locator("summary").click();
  await expect(shelf.locator(".life-action").first()).toBeVisible();
  // The sample has 14 gold: the shop says what's missing.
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
  const left = ["Story", "Chronicle", "Skills", "Powers", "Soul", "People", "Codex", "Graveyard"];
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
  await expect(page.locator(".life-karma")).toContainText("This life: +8 (Balanced). Your soul: +12");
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
  // Ten worlds' families, and since 0.30 the bloodlines that wake.
  await expect(page.locator(".life-codex > .faint").first()).toContainText(/^11 of \d+ articles\.$/);
  await expect(page.locator(".life-codex-entry", { hasText: "Bloodlines that wake" })).toHaveCount(1);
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
  // At 17: four action points (five with Early Riser) and three social points (four with Open Door), each shown as a number.
  await expect(dock(page).getByLabel("Action points: 5 of 5 left this year")).toBeVisible();
  await expect(dock(page).getByLabel("Social points: 4 of 4 left this year")).toContainText("4 / 4");
  await expect(sheet(page).locator(".life-name-rarity")).toHaveText("Common name");
  // Time with someone costs a social point, not an action point.
  await page.getByRole("tab", { name: "People", exact: true }).click();
  await page.locator(".life-person", { hasText: "Yuzu" }).getByRole("button", { name: "Time", exact: true }).click();
  await expect(page.locator(".life-latest")).toContainText("Yuzu");
  await expect(dock(page).getByLabel("Social points: 3 of 4 left this year")).toBeVisible();
  await expect(dock(page).getByLabel("Action points: 5 of 5 left this year")).toBeVisible();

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
  // The bottom of the tab is its last part (since 0.40 the schools hall; everyday training comes first).
  await expect(page.locator(".life-tabs > :last-child")).toBeInViewport();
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
  await expect(dock(page).getByLabel("Action points: 4 of 5 left this year")).toBeVisible();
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
  // Since 0.28 the preview has a life with a rival close by, rather than waiting years for one to turn up.
  await open(page, "?life=rival");
  await page.getByRole("tab", { name: "World", exact: true }).click();
  const rival = page.getByRole("region", { name: "This world's ways" }).locator(".life-ways-rival").first();
  await expect(rival).toContainText(/Power [\d,]+ here · yours [\d,]+/);
  await expect(rival).toContainText("0 m away");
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

test("v0.27: a real fight waits for your moves: a beast fights like a beast, the log opens with a line, and Auto plays it out", async ({ page }) => {
  await open(page, "?life=battle");
  // Since 0.28 the preview's fight is the beast taking the livestock, met head on, in the forest.
  const title = "Something is taking the livestock: a grey wolf the size of a horse";
  const battle = page.getByRole("dialog", { name: title });
  await expect(battle).toBeVisible();
  await expect(battle).toContainText("turn 0 of 12");
  // Found in a screenshot: the log box sat empty before the first move. The ground is named first.
  await expect(battle.locator(".life-bt-log li")).toHaveText(["Forest: Trees everywhere: everyone is a little harder to hit.", "You face each other. Pick your first move."]);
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
  await expect(battle.locator(".life-bt-log")).toContainText(/You use Strike(,| on) .*a grey wolf the size of a horse/);
  // Found in a screenshot: a bear used a ki technique. Animals fight with tooth, claw and hide.
  await expect(battle.locator(".life-bt-log")).toContainText(/A grey wolf the size of a horse uses (Maul|Gnash|Iron hide|Pounce|Heavy blow|Gather yourself|Strike|Guard)/);
  await expect(battle.locator(".life-bt-log")).not.toContainText(/the size of a horse uses (Ki|Inner)/);
  // Auto plays the rest out, and the report says how it ended before the rounds.
  await battle.getByRole("button", { name: /^Auto/ }).click();
  await expect(page.locator(".life-bt-moves")).toHaveCount(0);
  const report = page.getByRole("dialog", { name: title });
  await expect(report.locator(".life-outcome")).toBeVisible();
  await expect(report.locator(".life-outcome")).toHaveText(/\S/);
  const outcomeY = (await report.locator(".life-outcome").boundingBox())?.y ?? 1e9;
  const roundsY = (await report.locator(".life-rounds").boundingBox())?.y ?? 0;
  expect(outcomeY).toBeLessThan(roundsY);
  // Found in the report: a bear used Energy blast, and "Their power" listed ki. An animal is a beast.
  await expect(report.locator(".life-rounds")).not.toContainText(/the size of a horse uses (Ki|Inner|Energy)/);
  await expect(report).toContainText("Their power: beast");
  await expect(report).not.toContainText(/Their power: [^.]*\bki\b/);
});

test("v0.27: the Fight tab: the moves you carry into a fight, their mastery, and turn by turn on or off", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Fight", exact: true }).click();
  const moves = page.getByRole("region", { name: "Moves" });
  // The world's arts, since 0.30 the people's own move (a human's One More Push), and since 0.36 the spells
  // her water grade opens. Until she picks, spells take at most half the slots, so Ki sphere still comes along.
  await expect(moves).toContainText("4/4 carried");
  await expect(moves).toContainText("One More Push");
  await expect(moves).toContainText("Mastery 1");
  await expect(moves.getByRole("button", { name: "Carry Rain Needle", exact: true })).toHaveAttribute("aria-pressed", "false");
  // Put one down, and the count follows; pick it up again.
  const first = moves.getByRole("button", { name: "Carry Ki sphere", exact: true });
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await first.click();
  await expect(moves).toContainText("3/4 carried");
  await expect(first).toHaveAttribute("aria-pressed", "false");
  await first.click();
  await expect(moves).toContainText("4/4 carried");
  // Every life fights turn by turn unless you switch it off.
  const manual = moves.getByRole("checkbox", { name: "Fight turn by turn" });
  await expect(manual).toBeChecked();
  await manual.uncheck();
  await expect(manual).not.toBeChecked();
  // Switched off, a real fight plays out at once and reports.
  await page.locator(".life-action", { hasText: "Look for a real fight" }).click();
  await goIn(page);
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

test("v0.28: looking for a fight asks how you go in: its banner, who they are, their nature, and each way in with what it does", async ({ page }) => {
  await open(page, "?life=encounter");
  const enc = page.getByRole("dialog", { name: "Encounter: A master wants to test you" });
  await expect(enc).toBeVisible();
  // Found in a screenshot: the vertical seal showed one character of two. It's one character a line now, in any font.
  const chars = enc.locator(".life-enc-banner span");
  await expect(chars).toHaveText(["試", "し"]);
  const a = await chars.nth(0).boundingBox();
  const b = await chars.nth(1).boundingBox();
  expect(a && b && b.y >= a.y + a.height * 0.8 && Math.abs(a.x - b.x) < 6).toBeTruthy();
  await expect(enc).toContainText("First blood 一本勝負");
  const foe = enc.locator(".life-enc-foe");
  await expect(foe).toContainText("A rival school's master");
  await expect(foe).toContainText("Honourable");
  await expect(foe).toContainText(/× your power|% of your power|About your match/);
  await expect(foe).toContainText("Not to the death");
  // Each way in says what it does.
  const ways = enc.locator(".life-enc-ways li");
  await expect(ways).toHaveCount(2);
  await expect(ways.nth(0)).toContainText("Make it a formal duel");
  await expect(ways.nth(0)).toContainText("By the rules: nobody runs");
  await expect(ways.nth(1)).toContainText("Walk away");
  await expect(ways.nth(1)).toContainText("Nothing comes of it.");
  // A formal duel, turn by turn, to first blood; the Chronicle keeps how it went.
  await enc.getByRole("button", { name: "Make it a formal duel" }).click();
  const battle = page.locator(".life-battle:has(.life-bt-moves)");
  await expect(battle).toContainText("First blood");
  await clearModals(page);
  await page.getByRole("tab", { name: "Chronicle", exact: true }).click();
  await expect(page.locator(".life-chron-list li.deed")).toContainText([/A master wants to test you: you (beat|lost to) a rival school's master, in a formal duel\./]);
});

test("v0.28: everyone you know has a nature and four feelings toward you, and what you do together moves them", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "People", exact: true }).click();
  const yuzu = page.locator(".life-person", { hasText: "Yuzu" }).first();
  await expect(yuzu.locator(".life-heart-name")).toHaveText("Calm");
  await expect(yuzu.locator(".life-heart-seal")).toHaveText("静");
  const feel = yuzu.getByRole("group", { name: "How Yuzu feels about you" });
  await expect(feel.getByRole("meter")).toHaveCount(4);
  // A mother's trust follows the bond she has with you.
  await expect(feel.getByRole("meter", { name: "Trust" })).toHaveAttribute("aria-valuenow", "59");
  await expect(feel.getByRole("meter", { name: "Grudge" })).toHaveAttribute("aria-valuenow", "0");
  // Training together earns respect.
  const friend = page.locator(".life-person", { hasText: "Tamaki Mikado" }).first();
  const respect = friend.getByRole("meter", { name: "Respect" });
  await expect(respect).toHaveAttribute("aria-valuenow", "0");
  await friend.getByRole("button", { name: "Train", exact: true }).click();
  await clearModals(page);
  await page.getByRole("tab", { name: "People", exact: true }).click();
  await expect(page.locator(".life-person", { hasText: "Tamaki Mikado" }).first().getByRole("meter", { name: "Respect" })).toHaveAttribute("aria-valuenow", "3");
});

test("v0.28: the Chronicle: four grandparents above your parents, five chapters, and the moments of each", async ({ page }) => {
  await open(page);
  // Found in a screenshot: the tab bar had to hold one more tab; it wraps rather than running off the side.
  const bar = page.getByRole("tablist", { name: "Life" });
  expect(await bar.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBeTruthy();
  await page.getByRole("tab", { name: "Chronicle", exact: true }).click();
  const chron = page.locator(".life-chron");
  for (const side of ["Father's father", "Father's mother", "Mother's father", "Mother's mother"]) await expect(chron).toContainText(side);
  // Found on the tree: the father's father had the father's first name.
  await expect(chron).not.toContainText("Sho Ishida");
  await expect(chron).toContainText("Thrift (+15 money)");
  await expect(chron).toContainText("Quick hands (fight sense +3)");
  const ribbon = page.getByRole("navigation", { name: "Chapters" });
  await expect(ribbon.getByRole("button")).toHaveCount(5);
  await expect(ribbon.getByRole("button", { name: /II\. Youth/ })).toHaveAttribute("aria-pressed", "true");
  await expect(ribbon.getByRole("button", { name: /III\. Prime/ })).toBeDisabled();
  await ribbon.getByRole("button", { name: /I\. Childhood/ }).click();
  const page1 = page.getByRole("region", { name: "Chapter I: Childhood" });
  await expect(page1).toBeVisible();
  await expect(page1.locator(".life-chron-list li").first()).toContainText("age");
});

test("v0.28: after a win, the report comes first, then what you can do with the beaten: a beast has a body's skills, no family's", async ({ page }) => {
  await open(page, "?life=spoils");
  const enc = page.getByRole("dialog", { name: "Encounter: Something is taking the livestock" });
  await expect(enc.locator(".life-enc-foe")).toContainText("A beast");
  await enc.getByRole("button", { name: "Fight", exact: true }).click();
  await page.locator(".life-battle:has(.life-bt-moves)").getByRole("button", { name: /^Auto/ }).click();
  // Found in a run: the beaten bear's question came before the report of the fight. The report comes first.
  const report = page.getByRole("dialog").filter({ hasText: /your rank/ });
  await expect(report).toContainText("Their skills: Relentless.");
  await expect(report).not.toContainText(/Lucky|Scholar|Line\b/);
  await expect(page.getByRole("dialog", { name: "After the fight" })).toHaveCount(0);
  await report.getByRole("button", { name: "OK" }).click();
  const after = page.getByRole("dialog", { name: "After the fight" });
  await expect(after.getByRole("heading", { level: 2 })).toHaveText("A grey wolf the size of a horse is beaten");
  // Its moves by their names in the fight ("Iron hide", not "Iron Hide").
  // (Copy, or Take when the sample owns a skill that absorbs: the autoplayed sample changes with the engine.)
  await expect(after.getByRole("button", { name: /^(Copy|Take) the move Iron hide$/ })).toBeVisible();
  await expect(after.getByRole("button", { name: /^(Copy|Take) the move Maul$/ })).toBeVisible();
  // A wolf knows nothing of the map.
  await expect(after.getByRole("button", { name: "Ask what they know" })).toHaveCount(0);
  await after.getByRole("button", { name: "Spare them" }).click();
  await clearModals(page);
  await page.getByRole("tab", { name: "Chronicle", exact: true }).click();
  const deeds = page.locator(".life-chron-list li.deed");
  await expect(deeds).toContainText(["Something is taking the livestock: you beat a grey wolf the size of a horse.", "You spared a grey wolf the size of a horse."]);
});

test("v0.28: a god fight says the rules a god fights by: a boss at your power, played out to the report of the fight", async ({ page }) => {
  await open(page, "?life=god");
  const fight = page.locator(".life-battle:has(.life-bt-moves)");
  await expect(fight.getByRole("heading", { name: "Thor, to the death" })).toBeVisible();
  await expect(fight).toContainText("Boss 大将 · turn 0 of 20");
  await expect(fight).toContainText("Thor is as hard to hurt as you are, hits with half your skills' edge, finds you however well you dodge, and won't be held or stopped.");
  await expect(fight).toContainText("No one blow takes more than 40 from either of you, and near a god your wounds close at half speed.");
  // You and Thor start at the same power (the preview's god stands at exactly your match).
  const [mine, theirs] = await fight.locator(".life-bt-fighter").evaluateAll((xs) => xs.map((x) => x.textContent?.match(/([\d,]+) · speed/)?.[1]));
  expect(mine).toBeTruthy();
  expect(theirs).toBe(mine);
  // Played out, it ends on its own with the report of the fight (there is no action behind it to go back to).
  await fight.getByRole("button", { name: /^Auto/ }).click();
  const report = page.getByRole("dialog").filter({ hasText: /your rank/ });
  await expect(report).toBeVisible();
});

test("v0.29: the Gods tab's Curses: each curse with its seal, severity, bite, how to break it and the skill it leaves, an incense stick for the years, and the register", async ({ page }) => {
  await open(page, "?life=curse");
  await page.getByRole("tab", { name: "Gods", exact: true }).click();
  await page.getByRole("tablist", { name: "Gods" }).getByRole("tab", { name: /Curses/ }).click();
  const eagle = page.locator(".life-curse", { hasText: "Zeus's Eagle" }).first();
  await expect(eagle).toBeVisible();
  await expect(eagle.getByLabel("5 of 5")).toBeVisible();
  await expect(eagle).toContainText("To break it: ");
  await expect(eagle).toContainText(/Leaves you .+: level 10 if you break it, level 5 if you live it through\./);
  await expect(eagle.getByRole("img", { name: /years left to live it through/ })).toBeVisible();
  await expect(eagle.getByRole("button", { name: /Break/ })).toContainText("3 AP");
  // Found in a screenshot: "To break it:" went on with a capital letter.
  await expect(eagle).not.toContainText(/To break it: [A-Z]/);
  const scattered = page.locator(".life-curse", { hasText: "Scattered" }).first();
  await expect(scattered).toContainText("5 of 14");
  await expect(page.getByText("Curses you ended")).toBeVisible();
  await expect(page.locator("body")).toContainText("Andvari");
});

test("v0.29: the Fight tab: with every slot full, pick a move and then the slot it takes; keep it as a set and carry a set again", async ({ page }) => {
  await open(page, "?life=moves");
  await page.getByRole("tab", { name: "Fight", exact: true }).click();
  const moves = page.getByRole("region", { name: "Moves" });
  await expect(moves).toContainText("4/4 carried");
  const slots = moves.getByRole("list", { name: "Your slots" });
  await expect(slots.locator("li")).toHaveCount(4);
  // Found in a screenshot: an empty slot picked up the page's empty-state padding and fell out of line.
  const off = moves.locator(".life-moves-list li:not(.on)").first();
  const name = (await off.locator("b").textContent()) ?? "";
  await off.locator(".life-moves-toggle").click();
  await expect(moves.getByRole("status")).toContainText(`Every slot is full: click the move ${name} should take the place of.`);
  const first = slots.locator("button").first();
  await expect(first).toHaveAttribute("aria-label", new RegExp(`^Swap .+ for ${name}$`));
  await first.click();
  await expect(slots.locator("li").first()).toContainText(name);
  await expect(moves).toContainText("4/4 carried");
  await expect(moves.getByRole("status")).toHaveCount(0);
  // Keep it as set 2; carry set 1 is empty until kept.
  const sets = moves.getByRole("group", { name: "Movesets" });
  await expect(sets.getByRole("button", { name: "Carry set 1" })).toBeDisabled();
  await sets.getByRole("button", { name: "Keep what you carry as set 2" }).click();
  await expect(sets.locator(".life-moves-set").nth(1)).toContainText(name);
  await expect(sets.locator(".life-moves-set").nth(1)).toHaveClass(/\bon\b/);
  // Take a slot out, then carry set 2 back.
  await slots.locator("button").first().click();
  await expect(moves).toContainText("3/4 carried");
  await sets.getByRole("button", { name: "Carry Set 2" }).click();
  await expect(moves).toContainText("4/4 carried");
  await expect(slots.locator("li").first()).toContainText(name);
});

test("v0.29: in a fight a move used again and again in a row gets read, and its button says so", async ({ page }) => {
  await open(page, "?life=battle");
  const battle = page.getByRole("dialog", { name: /Something is taking the livestock/ });
  await expect(battle).toBeVisible();
  const strike = battle.locator(".life-bt-moves .life-bt-move").filter({ hasText: "Strike" });
  await strike.click();
  await expect(battle).toContainText("turn 1 of 12");
  if (!(await battle.isVisible())) return;
  await expect(strike).toContainText("read −8%");
  await expect(strike).toHaveClass(/\bread\b/);
});

test("v0.29: the mission office shows what each rank brings, and a mission asks how you go about it, with the odds", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Map", exact: true }).click();
  const office = page.getByRole("region", { name: "Mission office" });
  const perks = office.getByRole("list", { name: "What each rank brings" });
  await expect(perks.locator("li")).toHaveCount(6);
  await expect(perks.locator("li").first()).toContainText("E Badge: missions pay 10% more.");
  await expect(perks.locator("li").first()).toHaveClass(/\bnext\b/);
  await expect(perks.locator("li").nth(3)).toContainText("(100 gold a year)");
  await office.locator("li", { hasText: "Hunt down a desert bandit" }).getByRole("button", { name: "Take" }).click();
  const ask = page.locator(".modal", { hasText: "How do you go about it?" });
  await expect(ask).toBeVisible();
  await expect(ask.locator(".life-choices .btn")).toHaveCount(3);
  await expect(ask.locator(".life-choices .btn").first()).toHaveText(/^Track them down \(senses\), about \d+%$/);
  await ask.locator(".life-choices .btn").first().click();
  await clearModals(page);
  await expect(office).toContainText(/(1 done, 0 failed|0 done, 1 failed)/);
});

test("v0.30: the Path tab's orders: banners to join with the odds, each with both of its kanji, and joining shows the rank plaques", async ({ page }) => {
  await open(page);
  await clearModals(page);
  await page.getByRole("tab", { name: "Path", exact: true }).click();
  const hall = page.getByRole("region", { name: "Orders" });
  await expect(hall).toContainText("Orders of Tenka, Under-Heaven", { ignoreCase: true });
  const banners = hall.locator(".life-banner");
  await expect(banners).toHaveCount(3);
  const crane = banners.filter({ hasText: "The Crane School" });
  await expect(crane).toContainText("Edge: skills come quicker.");
  await expect(crane.getByRole("button", { name: /^Ask to join The Crane School, about \d+%$/ })).toBeVisible();
  // Found in a screenshot: the banner's vertical label measured 0 high and its two kanji sat on top of each other.
  const jp = crane.locator(".life-banner-jp");
  await expect(jp).toHaveText("鶴門");
  const box = await jp.boundingBox();
  expect(box!.height).toBeGreaterThan(box!.width * 1.5);
});

test("v0.30: in an order: the rank you hold lit among five plaques, the merit cord, the art it taught you, and its service", async ({ page }) => {
  await open(page, "?life=order");
  await page.getByRole("tab", { name: "Path", exact: true }).click();
  const hall = page.getByRole("region", { name: "Orders" });
  await expect(hall).toContainText("The Crane School");
  const plaques = hall.getByRole("list", { name: "Ranks of The Crane School" });
  await expect(plaques.locator("li")).toHaveCount(5);
  await expect(plaques.locator("li[aria-current=step]")).toHaveText("Senior student");
  await expect(hall.getByRole("img", { name: /^22 of 30 merit to Master/ })).toBeVisible();
  await expect(hall.locator(".life-knots span.tied")).toHaveCount(5);
  // Found in a screenshot: at the art's rank, with the art learned, it still said the art "comes at" that rank.
  await expect(hall).toContainText("It taught you its art at senior student: Crane's Turn.");
  await expect(hall).not.toContainText("Its art comes at");
  const serve = hall.getByRole("button", { name: /^Lead the dawn forms by the lake, about \d+%$/ });
  await serve.click();
  await clearModals(page);
  await expect(serve).toBeDisabled();
  await expect(serve).toHaveAttribute("title", "Once a year: again next year");
});

test("v0.30: the Powers tab: a bloodline's eye with the stages awake, each stage on its own line, and the world's tree of arts", async ({ page }) => {
  await open(page, "?life=order");
  await page.getByRole("tab", { name: "Powers", exact: true }).click();
  const line = page.getByRole("region", { name: "Bloodline: Star-reading Eyes" });
  await expect(line.getByRole("img", { name: "1 of 3 stages awake" })).toBeVisible();
  const stages = line.locator(".life-line-stages li");
  await expect(stages).toHaveCount(3);
  await expect(stages.first()).toHaveText("First star · Star-reading Glance");
  await expect(stages.nth(1)).toHaveText("Constellation · asleep");
  // Found in a screenshot: in a wrapping row the second stage's number ran into the first stage's move.
  const [a, b] = [await stages.first().boundingBox(), await stages.nth(1).boundingBox()];
  expect(b!.y).toBeGreaterThanOrEqual(a!.y + a!.height - 1);
  await expect(line).toContainText("Grief may wake the second stage, or 2 more hard wins.");
  const tree = page.getByRole("region", { name: "The arts of Tenka, Under-Heaven" });
  await expect(tree).toContainText("2 of 14 learned");
  await expect(tree.locator(".life-node.learned")).toHaveCount(2);
  await expect(tree.locator(".life-node", { hasText: "Sky walk" })).toContainText("from Inner ki");
  await expect(tree.locator(".life-node", { hasText: "Regrowth" })).toContainText("Not for your people");
});

test("v0.30: the Tome Kingdom: the knight exam asks which squad bids for you, and the tome's pages", async ({ page }) => {
  await open(page, "?life=tome");
  await page.getByRole("tab", { name: "Path", exact: true }).click();
  const hall = page.getByRole("region", { name: "Orders" });
  await expect(hall).toContainText("The knight exam");
  await expect(hall.getByLabel("Tome pages")).toContainText("Your tome has written 2 of 12 pages by itself: +6% to its arts.");
  await hall.getByRole("button", { name: /^Sit the knight exam/ }).click();
  // The duel with the examiner is a real fight: played out, then its report, then the captains bid.
  const duel = page.getByRole("dialog", { name: "The knight exam: the duel" });
  await expect(duel).toContainText("Spar");
  await duel.getByRole("button", { name: /^Auto/ }).click();
  await expect(duel).toContainText(/You (won|lost)\./);
  await duel.getByRole("button", { name: "OK" }).click();
  const ask = page.locator(".modal", { hasText: /The knight exam: \d of 3 trials passed\./ });
  await expect(ask).toBeVisible();
  const choices = ask.locator(".life-choices .btn");
  await expect(choices.last()).toHaveText("Not this year");
  // Some squad always bids: if no named one does, the Patchwork does.
  await expect(choices.first()).toHaveText(/^Join /);
  const squad = /^Join (.+?)( \(the squad of the turned-down\))?$/.exec(((await choices.first().textContent()) ?? "").trim())![1];
  await choices.first().click();
  await clearModals(page);
  await expect(hall.getByRole("list", { name: `Ranks of ${squad}` })).toBeVisible();
});

test("v0.30: the World tab: a place's own doing on its plaque, with what it weighs and the odds", async ({ page }) => {
  await open(page, "?life=tome");
  await page.getByRole("tab", { name: "World", exact: true }).click();
  const own = page.getByRole("region", { name: /^Only in / });
  await expect(own).toContainText("Only here");
  await expect(own).toContainText(/Copy a spell page \(control\), about \d+%/);
});

test("v0.30: Copy playtest notes says the order, the bloodline, the tome's pages and the towns' doings", async ({ page }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, "?life=order");
  await page.getByRole("button", { name: "Copy playtest notes" }).click();
  const notes = await page.evaluate(() => navigator.clipboard.readText());
  expect(notes).toContain("Order: crane-school rank 3 of 5 (22 merit); bloodline: star-eyes stage 1 of 3 (1 hard win); tome pages: 0; knight exams sat: 0; town doings: ");
  expect(notes).toMatch(/^App: Kakusei \d+\.\d+\.\d+$/m);
});

test("v0.31: the menu opens with Menu or Esc; set aside, swap and remove on the shelf, never in two places", async ({ page }) => {
  await open(page, "?life=shelf");
  await expect(page.locator(".page-head .sub")).toContainText("Aoi Ishida");
  // Esc opens the menu, and Esc closes it again.
  await page.keyboard.press("Escape");
  const menu = page.getByRole("dialog", { name: "Menu" });
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(menu.getByRole("heading", { name: /The shelf \(2 of 5\)/ })).toBeVisible();
  // The preview's shelf holds two other lives, not the one being played.
  const rows = menu.locator(".life-shelf-row");
  await expect(rows.locator("strong")).toHaveText(["Hana Kurogane", "Ren Higure"]);
  await expect(rows.first()).toContainText("The Hidden Valleys · age 14 · set aside 3 d ago");
  // In the menu's narrow column the buttons sit under the name, not squeezing it.
  const who = await rows.first().locator(".life-shelf-who").boundingBox();
  const buttons = await rows.first().locator(".life-shelf-do").boundingBox();
  expect(buttons!.y).toBeGreaterThan(who!.y + who!.height - 1);
  // Swap Ren in: Aoi goes on the shelf in his place.
  await rows.filter({ hasText: "Ren Higure" }).getByRole("button", { name: "Swap in" }).click();
  await expect(menu).toHaveCount(0);
  await expect(page.locator(".page-head .sub")).toContainText("Ren Higure · Grey City");
  await expect(page.locator(".toast").filter({ hasText: "Back to Ren Higure. Aoi Ishida is on the shelf." })).toBeVisible();
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(rows.locator("strong")).toHaveText(["Hana Kurogane", "Aoi Ishida"]);
  // Removing asks first, and Keep it keeps it.
  await rows.filter({ hasText: "Hana" }).getByRole("button", { name: "Remove" }).click();
  await expect(menu.getByRole("group", { name: "Remove Hana Kurogane" })).toContainText("Remove Hana for good? This can't be undone");
  await menu.getByRole("button", { name: "Keep it" }).click();
  await expect(rows).toHaveCount(2);
  await rows.filter({ hasText: "Hana" }).getByRole("button", { name: "Remove" }).click();
  await menu.getByRole("button", { name: "Remove for good" }).click();
  await expect(rows.locator("strong")).toHaveText(["Aoi Ishida"]);
  await expect(page.locator(".toast").filter({ hasText: "Hana Kurogane was removed from the shelf." })).toBeVisible();
  // Set Ren aside: a new birth, with both lives on the shelf there.
  await menu.getByRole("button", { name: "Set aside on the shelf" }).click();
  await expect(page.locator(".toast").filter({ hasText: "Ren Higure is on the shelf." })).toBeVisible();
  const card = page.getByRole("region", { name: "Lives on the shelf" });
  await expect(card.getByRole("heading", { name: /The shelf \(2 of 5\)/ })).toBeVisible();
  await expect(card.locator(".life-shelf-row strong")).toHaveText(["Ren Higure", "Aoi Ishida"]);
  await expect(page.getByRole("button", { name: "Be born", exact: true })).toBeVisible();
  // Taking one up from a birth leaves its place empty.
  await card.locator(".life-shelf-row").filter({ hasText: "Aoi" }).getByRole("button", { name: "Take up" }).click();
  await expect(page.locator(".page-head .sub")).toContainText("Aoi Ishida");
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(rows.locator("strong")).toHaveText(["Ren Higure"]);
});

test("v0.31: bring in a life file from the start screen, then take it up", async ({ page }) => {
  await open(page, "?life=new");
  const card = page.getByRole("region", { name: "Lives on the shelf" });
  await expect(card).toContainText("Lives you set aside wait here to be taken up again, up to 5.");
  await card.getByRole("button", { name: "Bring in a life file" }).click();
  await expect(page.locator(".toast").filter({ hasText: /is on the shelf now: take it up to play\./ })).toBeVisible();
  const row = card.locator(".life-shelf-row");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("The Tome Kingdom · age 12 · set aside just now");
  const name = await row.locator("strong").innerText();
  await row.getByRole("button", { name: "Take up" }).click();
  await expect(page.locator(".page-head .sub")).toContainText(`${name} · The Tome Kingdom`);
  await expect(sheet(page)).toContainText("age 12");
  // It comes back exactly as it was saved, a question still waiting included.
  await expect(page.getByRole("dialog", { name: /^Age 12 · year / })).toBeVisible();
  await clearModals(page);
  // The preview can't write files, and says what the app does instead.
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: "Copy to a file" }).click();
  await expect(page.locator(".toast").filter({ hasText: "In the app this copies the life to a .kakusei-life file" })).toBeVisible();
});

test("v0.31: the broadsheet prints the newest update first and its links go where it says", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("button", { name: "Read the broadsheet" }).click();
  const paper = page.getByRole("dialog", { name: "The Kakusei Broadsheet" });
  await expect(paper.locator(".life-paper-jp")).toHaveText("覚醒新報");
  await expect(paper.locator(".life-paper-line")).toContainText(/Special edition · Kakusei \d+\.\d+\.\d+ · \d+ updates in print/);
  // Since 0.40 the dock and the goal bots are the front page; 0.39, 0.38 and 0.37 come next.
  await expect(paper.locator(".life-paper-lead .life-paper-kicker")).toHaveText("No. 0.40 · Newest");
  await expect(paper.locator(".life-paper-lead h3")).toHaveText("Everything in reach, and ten bots that played to the end");
  await expect(paper.locator(".life-paper-lead").getByRole("button", { name: "Train tab (pin 留, watch 待)" })).toBeVisible();
  await expect(paper.locator(".life-paper-item .life-paper-kicker").first()).toHaveText("No. 0.39");
  await expect(paper.locator(".life-paper-item").first().locator("h4")).toHaveText("Schools of every world");
  await expect(paper.locator(".life-paper-item .life-paper-kicker").nth(1)).toHaveText("No. 0.38");
  await expect(paper.locator(".life-paper-item .life-paper-kicker").nth(2)).toHaveText("No. 0.37");
  await expect(paper.locator(".life-paper-item .life-paper-kicker").last()).toHaveText("No. 0.18");
  // A tab link closes the paper and opens the tab.
  await paper.locator(".life-paper-item").filter({ hasText: "No. 0.34" }).getByRole("button", { name: "Path tab (Becomings)" }).click();
  await expect(paper).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Path", exact: true })).toHaveAttribute("aria-selected", "true");
  // A Codex link opens that article.
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("button", { name: "Read the broadsheet" }).click();
  await paper.locator(".life-paper-item").filter({ hasText: "No. 0.29" }).getByRole("button", { name: /More in the Codex \(5 items\)/ }).click();
  await expect(page.getByRole("tab", { name: "Codex", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".life-codex")).toContainText("0.29: curses from the myths, fights you can lose, your own movesets, missions that matter");
  // The menu link opens the menu.
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Read the broadsheet" }).click();
  await paper.locator(".life-paper-item").filter({ hasText: "No. 0.33" }).getByRole("button", { name: "Menu (Copy playtest notes)", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
});

test("v0.31: dev mode shows the numbers and each action's id, reads only, and is kept on this PC", async ({ page }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page);
  await expect(page.getByRole("region", { name: "Dev mode" })).toHaveCount(0);
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByLabel("Dev mode: show the numbers behind the game").check();
  await page.getByRole("button", { name: "Back to the game" }).click();
  const dev = page.getByRole("region", { name: "Dev mode" });
  await expect(dev).toContainText(/App\s*Kakusei \d+\.\d+\.\d+/);
  await expect(dev).toContainText(/Life id\s*life-/);
  await expect(dev).toContainText(/Actions\s*\d+ of \d+ open/);
  await expect(dev).toContainText(/Shelf\s*0 of 5/);
  // Each action shows its id.
  await page.getByRole("tab", { name: "Train", exact: true }).click();
  const first = page.locator(".life-action[data-action]").first();
  const id = await first.getAttribute("data-action");
  expect(id).toBeTruthy();
  expect(await first.evaluate((el) => getComputedStyle(el, "::after").content)).toBe(`"${id}"`);
  // Copy save JSON is this life's save.
  await dev.getByRole("button", { name: "Copy save JSON" }).click();
  const save = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
  expect(save.name).toBe("Aoi");
  expect(save.v).toBe(1);
  // Kept on this PC.
  await page.reload();
  await page.addStyleTag({ content: ".preview-banner { display: none }" });
  await page.getByRole("navigation").getByRole("button", { name: "Life", exact: true }).click();
  await expect(page.getByRole("region", { name: "Dev mode" })).toBeVisible();
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByLabel("Dev mode: show the numbers behind the game").uncheck();
  await page.getByRole("button", { name: "Back to the game" }).click();
  await expect(page.getByRole("region", { name: "Dev mode" })).toHaveCount(0);
  expect(await first.evaluate((el) => getComputedStyle(el, "::after").content)).toBe("none");
});

test("v0.31: the stall's new unlocks: a crest frame on the sheet and a people chosen for the next birth", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  await liveToTheEnd(page);
  const death = page.locator(".life-death");
  await death.getByRole("button", { name: "Face the judge" }).click();
  await judgedThrough(page);
  const shop = death.locator(".life-shop");
  for (const name of ["People's Thread", "Wanderer's Bundle", "Last Ember", "Lacquer Crests"]) await expect(shop.locator(".life-action", { hasText: name })).toBeVisible();
  await expect(shop.locator(".life-action", { hasText: "Last Ember" })).toContainText("(0/3)");
  // Two crests open two frames; the sheet's crest wears the one chosen.
  await shop.locator(".life-action", { hasText: "Lacquer Crests" }).click();
  await shop.locator(".life-action", { hasText: "Lacquer Crests" }).click();
  await expect(shop.locator(".life-action", { hasText: "Lacquer Crests" })).toContainText("(2/4)");
  const frames = shop.getByRole("radiogroup", { name: "Crest frame" });
  await expect(frames.getByRole("radio")).toHaveCount(3);
  await frames.getByRole("radio", { name: "Gold leaf" }).check({ force: true });
  await expect(sheet(page).locator(".life-sigil")).toHaveClass(/crest-gold/);
  await expect(page.locator(".toast").filter({ hasText: "Your crest now wears gold leaf." })).toBeVisible();
  // People's Thread: born again as the people chosen.
  await shop.locator(".life-action", { hasText: "People's Thread" }).click();
  await death.getByLabel("World to be born in").selectOption("grimoire");
  await death.getByLabel("Your people").selectOption({ label: "Dwarves" });
  await death.getByRole("button", { name: "Be born again in The Tome Kingdom" }).click();
  await expect(sheet(page)).toContainText("age 0 · Dwarves");
  await expect(sheet(page).locator(".life-sigil")).toHaveClass(/crest-gold/);
});

test("v0.31: Copy playtest notes says the shelf, the embers, the crest and whether the people can be chosen", async ({ page }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, "?life=shelf");
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: "Copy playtest notes" }).click();
  const notes = await page.evaluate(() => navigator.clipboard.readText());
  expect(notes).toContain("Shelf: 2 of 5 set aside; embers held: 0, none carried; crest: plain; people chosen: can't");
});

test("v0.32: a scene says what kind it is and who it's about, and the answer is told in the story", async ({ page }) => {
  await open(page, "?life=threads");
  const scene = page.getByRole("dialog", { name: /^Age 17 · year \d+$/ });
  await expect(scene.locator(".life-thread-tag")).toHaveText(/The cast · Lan Shui, scene 2 of 3/);
  await expect(scene).toContainText("Lan Shui has been invited to the Heaven Cup's qualifiers");
  await scene.getByRole("button", { name: "Train with her every day" }).click();
  await clearModals(page);
  await expect(page.getByText("She went. She made the second round.").first()).toBeVisible();
});

test("v0.32: the Soul tab counts the scenes met, by kind, and the cast you know", async ({ page }) => {
  await open(page, "?life=threads");
  await page.getByRole("dialog", { name: /^Age 17/ }).getByRole("button", { name: "Train with her every day" }).click();
  await clearModals(page);
  await page.getByRole("tab", { name: "Soul", exact: true }).click();
  // The soul's 5 from past lives and this life's 8 (4 of a life's stages, 1 bond, 1 of Tenka, 2 of Lan Shui's).
  await expect(page.getByRole("heading", { name: /Scenes met: 13 of 339/ })).toBeVisible();
  const kinds = page.getByRole("list", { name: "Scenes met, by kind" });
  await expect(kinds.getByRole("listitem").filter({ hasText: "Of the worlds" })).toContainText("4 of 120");
  await expect(kinds.getByRole("listitem").filter({ hasText: "Of a life" })).toContainText("5 of 47");
  await expect(kinds.getByRole("listitem").filter({ hasText: "The cast" })).toContainText("2 of 90");
  await expect(kinds.getByRole("listitem").filter({ hasText: "Bonds" })).toContainText("2 of 32");
  await expect(kinds.getByRole("listitem").filter({ hasText: "Breakthroughs" })).toContainText("0 of 30");
  const cast = page.getByRole("list", { name: "The cast you know in this life" });
  await expect(cast.getByRole("listitem")).toHaveCount(1);
  await expect(cast).toContainText("Lan Shui · scene 2 of 3");
});

test("v0.32: how often scenes come is set in the menu, kept on this PC, and shown in dev mode", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  const menu = page.getByRole("dialog", { name: "Menu" });
  const pace = menu.getByRole("radiogroup", { name: "How often scenes come" });
  await expect(pace.getByRole("radio", { name: /^Usual/ })).toBeChecked();
  await expect(menu.locator(".life-pace")).toContainText("About 50% of years bring one");
  await pace.getByRole("radio", { name: "Off" }).check();
  await expect(menu.locator(".life-pace")).toContainText("Off: no scenes come");
  await menu.getByLabel("Dev mode: show the numbers behind the game").check();
  await page.getByRole("button", { name: "Back to the game" }).click();
  await expect(page.getByRole("region", { name: "Dev mode" })).toContainText(/Scenes\s*\d+ met this life, pace Off/);
  // Kept on this PC.
  await page.reload();
  await page.addStyleTag({ content: ".preview-banner { display: none }" });
  await page.getByRole("navigation").getByRole("button", { name: "Life", exact: true }).click();
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Menu" }).getByRole("radio", { name: "Off" })).toBeChecked();
  // Off means no scenes: five years pass without one.
  await page.getByRole("dialog", { name: "Menu" }).getByLabel("Dev mode: show the numbers behind the game").uncheck();
  await page.getByRole("button", { name: "Back to the game" }).click();
  const before = await page.locator(".life-thread-tag").count();
  await page.getByRole("button", { name: "+5 years" }).click();
  for (let i = 0; i < 12; i++) {
    await expect(page.locator(".life-thread-tag")).toHaveCount(before);
    if (!(await page.locator(".modal, .life-battle").first().isVisible())) break;
    await clearModals(page);
  }
});

test("v0.32: Copy playtest notes says the scenes met, by kind, the cast known and the pace", async ({ page }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, "?life=threads");
  await page.getByRole("dialog", { name: /^Age 17/ }).getByRole("button", { name: "Train with her every day" }).click();
  await clearModals(page);
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: "Copy playtest notes" }).click();
  const notes = await page.evaluate(() => navigator.clipboard.readText());
  expect(notes).toContain("Scenes: 8 this life (world 1, stage 4, people 0, break 0, cast 2, bond 1); cast known 1; pace Usual; soul has met 13 of 339");
  // Ids and counts only: no scene's words, no cast name.
  expect(notes).not.toContain("Heaven Cup");
  expect(notes).not.toContain("Lan Shui");
});

test("v0.33: the start screen asks where and how you're born and which vows you take, before Be born; the sheet wears the seals", async ({ page }) => {
  await open(page, "?life=new");
  await page.getByRole("radio", { name: /Tenka/ }).click();
  // The choices come before the button, so nobody is born past them.
  const row = await page.locator(".life-birth-row").boundingBox();
  const born = await page.getByRole("button", { name: "Be born", exact: true }).boundingBox();
  expect(row!.y).toBeLessThan(born!.y);
  await page.locator("#life-where").selectOption({ label: "Dojo Hill" });
  await expect(page.locator(".life-birth-row")).toContainText("Six schools on one hill, all rivals.");
  await page.locator("#life-how").selectOption("star");
  await expect(page.locator(".life-birth-row")).toContainText("A star came down over the hills as you came into the world. People still talk about it. Potential +0.05, renown +5");
  const vows = page.getByRole("group", { name: "Challenges" });
  await expect(vows.getByRole("button")).toHaveCount(6);
  await vows.getByRole("button", { name: /Iron Soul/ }).click();
  await vows.getByRole("button", { name: /Hunted/ }).click();
  await expect(vows.getByRole("button", { name: /Iron Soul/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".life-vow-count")).toHaveText("2 vows sworn: kept for this whole life and carried to an heir.");
  // Take one back.
  await vows.getByRole("button", { name: /Hunted/ }).click();
  await expect(page.locator(".life-vow-count")).toHaveText("1 vow sworn: kept for this whole life and carried to an heir.");
  await page.getByRole("button", { name: "Be born", exact: true }).click();
  await expect(sheet(page)).toContainText("age 0");
  await expect(sheet(page)).toContainText("At Dojo Hill");
  await expect(page.locator(".life-story")).toContainText("Under a falling star, in Dojo Hill: A star came down over the hills");
  const seals = sheet(page).getByRole("group", { name: "Challenges" }).getByRole("img");
  await expect(seals).toHaveCount(1);
  await expect(seals.first()).toHaveText("鉄");
  await expect(seals.first()).toHaveAttribute("aria-label", /^Iron Soul: No going back/);
});

test("v0.33: the start screen's note on whose worlds these are runs the card's width (it shared a class with the Only-here plaque)", async ({ page }) => {
  await open(page, "?life=new");
  const note = page.locator(".life-own-note");
  await expect(note).toContainText("These worlds, their people and their powers are Kakusei's own");
  const box = await note.boundingBox();
  expect(box!.width).toBeGreaterThan(500);
  expect(box!.height).toBeLessThan(80);
});

test("v0.33: the Gods tab's Reckoning: wrath by pantheon with its odds, the god who strikes first, being sensed, challengers, and the veil", async ({ page }) => {
  await open(page, "?life=reckon");
  // Years lived beside the age, and the seals of the vows.
  await expect(sheet(page)).toContainText("Girl, age 17 · Human · 58 years lived");
  await expect(sheet(page).getByRole("group", { name: "Challenges" }).getByRole("img")).toHaveText(["鉄", "狩"]);
  await page.getByRole("tab", { name: "Gods", exact: true }).click();
  await page.getByRole("tab", { name: /Reckoning/ }).click();
  const threats = page.getByRole("list", { name: "What's coming for you" }).getByRole("listitem");
  await expect(threats).toHaveCount(4);
  // Two Greek gods slain and Hunted: (5% + 2×3% + 2 times come×3%) ×2 = 34%.
  await expect(threats.nth(0)).toContainText("Wrath of the Greek gods");
  await expect(threats.nth(0)).toContainText("34% a year");
  await expect(threats.nth(0)).toContainText("2 of theirs slain; every time they come they come more often. Came 2 times: 1 won, 1 lost.");
  await expect(threats.nth(0).getByRole("meter")).toHaveAttribute("aria-valuenow", "34");
  // Hunted lowers the line a god strikes from to 60% of the gods' 16,000.
  await expect(threats.nth(1)).toContainText("A god strikes first");
  await expect(threats.nth(1)).toContainText("From 9,600 on the one ladder");
  await expect(threats.nth(2)).toContainText("You ring out at 1 (2 or more is heard): 2 gods slain. Came 1 time: 1 won, 0 lost.");
  await expect(threats.nth(3)).toContainText("(now 7, best 14). Came 4 times: 3 won, 1 lost.");
  await expect(page.locator(".life-reckoning")).toContainText("The gods fight you ×1.15 harder: ×1.05 for each of them you've slain or made yield, ×1.6 at most.");
  // Veiling needs control 40; this life has 1.
  await expect(page.getByRole("button", { name: /Veil your power/ })).toBeDisabled();
});

test("v0.33: Iron Soul closes Set aside, Copy to a file and Swap in, and says why", async ({ page }) => {
  await open(page, "?life=reckon");
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  const menu = page.getByRole("dialog", { name: "Menu" });
  const why = "Iron Soul: this life can't be set aside, copied or swapped out";
  for (const name of ["Set aside on the shelf", "Copy to a file"]) {
    await expect(menu.getByRole("button", { name })).toBeDisabled();
    await expect(menu.getByRole("button", { name })).toHaveAttribute("title", why);
  }
  const rows = menu.locator(".life-shelf-row");
  await expect(rows).toHaveCount(2);
  for (const r of await rows.all()) {
    await expect(r.getByRole("button", { name: "Swap in" })).toBeDisabled();
    await expect(r.getByRole("button", { name: "Swap in" })).toHaveAttribute("title", why);
  }
  // Copy playtest notes still works: it changes nothing.
  await expect(menu.getByRole("button", { name: "Copy playtest notes" })).toBeEnabled();
});

test("v0.33: Copy playtest notes tells nearly everything about the run, with ids and counts and nobody's name", async ({ page }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, "?life=reckon");
  await page.getByRole("button", { name: "Copy playtest notes" }).first().click();
  const notes = await page.evaluate(() => navigator.clipboard.readText());
  expect(notes).toContain("Life: age 17 (58 years lived), alive, world tenka");
  expect(notes).toMatch(/Start: born in year 962 \(now 979\); .*birth: storm \(In a storm\).*challenges: Iron Soul, Hunted/);
  expect(notes).toMatch(/Growth ×[\d.]+: people ×/);
  expect(notes).toContain("Fights by kind (won-lost-fled, since 0.33): bandit 9-1, beast 6-0, challenger 3-1, wrath 1-1, sensed 1-0");
  expect(notes).toContain("Fight shape: close wins 3, clean wins 8, health lost in all 410; win streak 7 (best 14)");
  expect(notes).toContain("Wrath: greek (2 slain, came 2: 1-1, 34% now); gods ×1.15 warier");
  expect(notes).toContain("challengers: 3-1");
  expect(notes).toContain("History (every 10 years lived;");
  expect(notes).toContain("  40/40: 2,460 B,");
  expect(notes).toContain("  50/9: 2,460 B,");
  // No names: not the life's people, not the watchers from beyond.
  for (const who of ["Tallyman", "Hush-Warden", "Seam-Mender", "Lamplighter", "Grey Assessor"]) expect(notes).not.toContain(who);
});

test("v0.34: the Skills tab is compact: folded rows, Show all descriptions kept on this PC, find and filter by kind", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Skills", exact: true }).click();
  const list = page.getByRole("list", { name: "Your skills" });
  const rows = list.getByRole("listitem");
  const total = await rows.count();
  expect(total).toBeGreaterThan(5);
  // Folded: no row shows what it does until opened.
  await expect(list.locator(".life-skill-more")).toHaveCount(0);
  const all = page.getByRole("button", { name: "Show all descriptions" });
  await all.click();
  await expect(list.locator(".life-skill-more")).toHaveCount(total);
  await expect(page.getByRole("button", { name: "Fold all descriptions" })).toHaveAttribute("aria-pressed", "true");
  // One row can still be folded on its own.
  const thumb = rows.filter({ hasText: "Green Thumb" });
  await thumb.locator(".life-skill-toggle").click();
  await expect(list.locator(".life-skill-more")).toHaveCount(total - 1);
  // Kept on this PC: open again after a reload.
  await page.reload();
  await page.getByRole("navigation").getByRole("button", { name: "Life", exact: true }).click();
  await page.getByRole("tab", { name: "Skills", exact: true }).click();
  await expect(page.getByRole("list", { name: "Your skills" }).locator(".life-skill-more")).toHaveCount(total);
  await page.getByRole("button", { name: "Fold all descriptions" }).click();
  await expect(page.getByRole("list", { name: "Your skills" }).locator(".life-skill-more")).toHaveCount(0);
  // Find by name, or by what it does; filter by kind.
  await page.getByRole("searchbox", { name: "Find a skill" }).fill("green thumb");
  await expect(page.getByRole("list", { name: "Your skills" }).getByRole("listitem")).toHaveCount(1);
  await page.getByRole("searchbox", { name: "Find a skill" }).fill("zzzz");
  await expect(page.getByText("No skill matches.")).toBeVisible();
  await page.getByRole("searchbox", { name: "Find a skill" }).fill("");
  await page.getByRole("combobox", { name: "Kind" }).selectOption({ label: "Race gift" });
  const gifts = page.getByRole("list", { name: "Your skills" }).getByRole("listitem");
  await expect(gifts.first()).toContainText("Race gift");
  for (const t of await gifts.allTextContents()) expect(t).toContain("Race gift");
});

test("v0.34: seal the one you beat into your grimoire or yourself; the sealed panel; the Last Hour ends a road", async ({ page }) => {
  await open(page, "?life=sealspoils");
  await goIn(page);
  await page.locator(".life-battle:has(.life-bt-moves)").getByRole("button", { name: /^Auto/ }).click();
  const report = page.getByRole("dialog").filter({ hasText: /your rank/ });
  if (await report.isVisible()) await report.getByRole("button", { name: "OK" }).click();
  const after = page.getByRole("dialog", { name: "After the fight" });
  // Seal arts 64 and Thoth's scroll: Page-Binding opens; Body-Binding too (50).
  const intoBook = after.getByRole("button", { name: "Seal them into your grimoire" });
  const intoSelf = after.getByRole("button", { name: "Seal them inside yourself" });
  await expect(intoBook).toBeEnabled();
  await expect(intoSelf).toBeEnabled();
  await expect(after).toContainText(/Page-Binding \(頁封\): a page, power \+\d+%/);
  await expect(after).toContainText(/Body-Binding \(身封\): its strength in your blood, power \+\d+%.*It will try to get out\. Chance \d+%/);

  // The undying sample with all ten knots tied: the Last Hour waits on the Undying tab.
  await open(page, "?life=lasthour");
  await page.getByRole("tab", { name: "Undying", exact: true }).click();
  const hour = page.getByRole("region", { name: "the Last Hour" });
  await expect(hour).toContainText("The Pact road is walked. The Last Hour waits.");
  await expect(hour.getByRole("button", { name: /Face the Last Hour \(終刻\): the Pact road/ })).toBeVisible();
  // The cord says the road waits, not that the demon holds your death yet; and the terms.
  const pact = page.getByRole("region", { name: "Pact", exact: true });
  await expect(pact).toContainText("Terms of years");
  await expect(pact).toContainText("power +30% (the most a pact gives)");
  await expect(pact).toContainText("the Last Hour waits");
  await expect(pact).not.toContainText("it holds your death");
  // Those you sealed: a page and a demon in you, each with a way to free them.
  const sealed = page.getByRole("region", { name: "Sealed" });
  await expect(sealed).toContainText("Page-Binding: 1 / 3");
  await expect(sealed).toContainText("Body-Binding: 1 / 2");
  await sealed.getByRole("button", { name: /Free the mountain bandit from your grimoire/ }).click();
  await clearModals(page);
  await expect(sealed).toContainText("Page-Binding: 0 / 3");
  await expect(sealed).not.toContainText("the mountain bandit");
});

test("v0.34: becomings: the Twilight King's demons as a string of lanterns, the head a person you live with; from outside, the ways in", async ({ page }) => {
  await open(page, "?life=becoming");
  await page.getByRole("tab", { name: /^Path/ }).click();
  const card = page.getByRole("region", { name: "Becoming" });
  await expect(card.getByRole("heading", { name: /The Twilight King's demons/ })).toBeVisible();
  await expect(card).toContainText("Called at 17. Sōen, the Twilight King, is your head.");
  await expect(card.getByRole("list", { name: "Ranks of the Twilight King's demons" }).locator('li[aria-current="step"]')).toContainText("Greater Bell");
  await expect(card.getByRole("meter", { name: "Sōen's favour" })).toHaveAttribute("aria-valuenow", "42");
  await expect(card).toContainText("Merit 2 of 4 for First Bell (and tier 7)");
  await expect(card).toContainText("Lesser Bell: You eat what demons eat. (karma −3)");
  await expect(card.getByRole("button", { name: "Rise to First Bell" })).toBeDisabled();
  await expect(card.getByRole("button", { name: "Face Sōen, the Twilight King" })).toBeDisabled();
  await expect(card.getByRole("button", { name: "Break with Sōen" })).toBeEnabled();
  // The head is a person: an audience, not "time with".
  await page.getByRole("tab", { name: /^People/ }).click();
  const row = page.locator(".life-person", { hasText: "Sōen" });
  await expect(row).toContainText("head of his kind (the Twilight King)");
  await expect(row.getByRole("button", { name: "Time" })).toHaveCount(0);
  await row.getByRole("button", { name: "Audience" }).click();
  await clearModals(page);
  await page.getByRole("tab", { name: /^Path/ }).click();
  await expect(card.getByRole("meter", { name: "Sōen's favour" })).toHaveAttribute("aria-valuenow", "48");
  // From outside (the Tenka sample): who rules the kind, and every way in.
  await open(page);
  await page.getByRole("tab", { name: /^Path/ }).click();
  const out = page.getByRole("region", { name: "Becoming" });
  await expect(out.getByRole("heading", { name: /The heirs of Ending/ })).toBeVisible();
  await expect(out).toContainText("Shūen, the God of Ending (終焉), rules them.");
  await expect(out.getByRole("list", { name: "Ranks of the heirs of Ending" }).locator('li[aria-current="step"]')).toHaveCount(0);
  await expect(out.getByRole("meter")).toHaveCount(0);
});

// 0.35.2 縁 birth codes: the same world, year, history and challenges as a friend's life, never their spin.
test("a birth code copies from a life and brings a friend into the same world; typos and closed worlds are refused", async ({ page }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page);
  await page.getByRole("button", { name: /Birth code/ }).first().click();
  const code = await page.evaluate(() => navigator.clipboard.readText());
  expect(code).toMatch(/^tenka-\d+-[0-9a-z]+-[0-9a-z]+-[0-9a-z]{2}$/);
  await expect(page.locator(".toast").filter({ hasText: `Birth code copied: ${code}.` })).toBeVisible();
  const year = Number(code.split("-")[1]);

  await page.getByRole("button", { name: "New life" }).first().click();
  await page.getByRole("button", { name: "End this life" }).click();
  const box = page.getByLabel("A friend's birth code");
  const status = page.locator(".life-code [role=status]");
  await expect(status).toContainText("Nothing goes online");
  // A typo in the last letters.
  await box.fill(code.slice(0, -1) + (code.endsWith("a") ? "b" : "a"));
  await expect(status).toHaveClass(/bad/);
  await expect(status).toContainText("typo");
  // A world this soul hasn't opened.
  await box.fill(codeOf({ world: "heroes", year: 400, branch: [], vows: [] }));
  await expect(status).toContainText("haven't opened yet");
  // The friend's own code: their world is picked, and the year is theirs.
  await page.getByRole("radio", { name: /The Tome Kingdom/ }).click();
  await box.fill(code);
  await expect(page.getByRole("radio", { name: /Tenka, Under-Heaven/ })).toHaveAttribute("aria-checked", "true");
  await expect(status).toContainText(`Born into the same Tenka, Under-Heaven, in year ${year}`);
  await expect(status).not.toHaveClass(/bad/);
  await page.getByRole("button", { name: "Be born", exact: true }).click();
  await expect(page.locator(".life-story")).toContainText("Born by a birth code");
  // The same code from the menu.
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: /Birth code/ }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code);
});

// 0.35.2 価 price skills: each says how it's beaten.
test("a price skill's card says what beats it", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Codex", exact: true }).click();
  await page.getByLabel("Search the Codex").fill("ember pledge");
  const entry = page.locator(".life-codex-entry", { hasText: "Ember Pledge" }).first();
  await expect(entry).toContainText("Beaten by: A foe who baits you to break your pledge.");
});

// 0.36 Worlds true to themselves: the wall and its one way past, element spells by grade, the Tome Kingdom grimoire
// with pages to bind, each world's own training, and how the great ones fight.
test("v0.36: the wall card, the fire tome's pages to bind, the element spell ladder and the world's own training", async ({ page }) => {
  await open(page, "?life=wall");
  await page.getByRole("tab", { name: /^Powers/ }).click();
  const wall = page.getByRole("region", { name: "The wall" });
  await expect(wall.getByRole("heading", { name: /The wall: power 8 of 10/ })).toBeVisible();
  await expect(wall.getByRole("list", { name: "The ladder" }).locator('li[aria-current="step"]')).toHaveText("8");
  await expect(wall).toContainText("The one way past: The Last Page");
  await expect(wall).toContainText("Its price:");
  // Eight pages written of twelve: the button is there, shut, and says why.
  await expect(wall.getByRole("button", { name: "Open your tome's last page" })).toBeDisabled();
  await expect(wall).toContainText("Your tome has 8 of 12 pages: fill it first");

  const tome = page.getByRole("region", { name: "Your tome" });
  await expect(tome.getByRole("heading", { name: "Your fire tome" })).toBeVisible();
  await expect(tome).toContainText("8 of 12 pages written · spell slots 4 of 4 (filled with its best pages until you choose)");
  await expect(tome.getByRole("list", { name: "Pages" }).locator("li.written")).toHaveCount(5);
  // Until you choose, the four slots hold the strongest pages written; the first page waits.
  await expect(tome.getByRole("button", { name: "Unbind Crimson Spear", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(tome.getByRole("button", { name: "Bind Spark Volley", exact: true })).toHaveAttribute("aria-pressed", "false");
  await tome.getByRole("button", { name: "Bind Spark Volley", exact: true }).click();
  // A full tome drops one choice for the new page; the slots stay 4 of 4 and the note about best pages goes.
  await expect(tome.getByRole("button", { name: "Unbind Spark Volley", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(tome.getByRole("button", { name: /^Unbind / })).toHaveCount(4);
  await expect(tome).toContainText("8 of 12 pages written · spell slots 4 of 4");
  await expect(tome).not.toContainText("filled with its best pages");

  await page.getByRole("tab", { name: "Train", exact: true }).click();
  const spells = page.getByRole("region", { name: "Element spells" });
  await expect(spells).toContainText("Fire");
  await expect(spells.locator(".life-elspell.known", { hasText: "Kindling Palm" })).toBeVisible();
  await expect(spells.locator(".life-elspell.known", { hasText: "Cinder Spiral" })).toBeVisible();
  await expect(spells.locator(".life-elspell:not(.known)", { hasText: "Sovereign" }).first()).toBeVisible();

  const reg = page.getByRole("region", { name: "Your world's training" });
  await expect(reg.locator("li")).toHaveCount(3);
  const bar = reg.getByRole("meter", { name: "Read your tome aloud: sessions" });
  await expect(bar).toHaveAttribute("aria-valuenow", "4");
  await expect(reg).toContainText("4 sessions · next scene in 1");
  await reg.getByRole("button", { name: "Read your tome aloud" }).click();
  await clearModals(page);
  await page.getByRole("tab", { name: "Train", exact: true }).click();
  await expect(bar).toHaveAttribute("aria-valuenow", "5");
  await expect(reg).toContainText("5 sessions · next scene in 10");
});

test("v0.36: the champions on the Crossroads ladder say how they fight and how to answer it", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: /^Crossroads/ }).click();
  const styled = page.locator(".life-ladder .life-style");
  await expect(styled.first()).toBeVisible();
  expect(await styled.count()).toBeGreaterThan(2);
  await expect(styled.first()).toContainText("Answer:");
});

// 0.37 Below, above and outside: your world's underworld and heaven walked alive, the god outside it, and the crown.
test("v0.37: Below & above shows the world's underworld going down and heaven going up, the god outside and the crown", async ({ page }) => {
  await open(page, "?life=realm");
  await page.getByRole("tab", { name: /^Gods/ }).click();
  await page.getByRole("tab", { name: "Below & above" }).click();
  const below = page.getByRole("region", { name: "The Ironroot Pits" });
  await expect(below).toContainText("Underworld · 2 of 3");
  const floors = below.getByRole("list", { name: "The Ironroot Pits: floors" }).locator("li");
  await expect(floors).toHaveCount(3);
  // Read going down: floor 1 at the top, the two taken lit, the third waiting.
  await expect(floors.first()).toContainText("The Root Gate");
  await expect(floors.first()).toContainText("Taken from the Root Jailer");
  await expect(below.locator("li.done")).toHaveCount(2);
  await expect(below.locator('li[aria-current="step"]')).toContainText("Kept by the Iron Root");
  const above = page.getByRole("region", { name: "The Cloud Orchards" });
  await expect(above).toContainText("Heaven · 0 of 3");
  // Read going up: tier 3 at the top, tier 1 waiting at the bottom.
  const tiers = above.getByRole("list", { name: "The Cloud Orchards: tiers" }).locator("li");
  await expect(tiers.first()).toContainText("The Highest Tree");
  await expect(tiers.last()).toHaveAttribute("aria-current", "step");
  await expect(above.getByRole("button", { name: /^Climb the Cloud Orchards/ })).toBeEnabled();
  // The god outside is shut until 25 and the wall, and says why; the crown counts three worlds unmade before.
  const outer = page.getByRole("region", { name: "The god outside" });
  await expect(outer.getByRole("heading")).toContainText("The Star That Eats");
  await expect(outer.getByRole("button", { name: /^Face the Star That Eats/ })).toBeDisabled();
  const crown = page.getByRole("region", { name: "God of All Worlds" });
  await expect(crown.getByRole("heading")).toHaveText(/Worlds unmade: 3 of 10/);
  await expect(crown.locator("li.on")).toHaveCount(3);
  await expect(crown.getByText("Grey City: unmade")).toHaveCount(1);
  await expect(page.locator(".life-wrealms")).toContainText("Now: ×1.04.");

  // Go down to the third floor: the fight plays out, and whatever happens, the year's try is spent.
  await below.getByRole("button", { name: /^Go down into the Ironroot Pits \(floor 3 of 3\)/ }).click();
  await clearModals(page);
  await page.getByRole("tab", { name: /^Gods/ }).click();
  await page.getByRole("tab", { name: "Below & above" }).click();
  const taken = await below.locator("li.done").count();
  if (taken === 3) {
    await expect(below).toContainText("Underworld · you rule it");
    await expect(below.getByRole("button")).toHaveCount(0);
    await expect(page.locator(".life-wrealms")).toContainText("Now: ×1.06.");
  } else {
    expect(taken).toBe(2);
    await expect(below.getByRole("button", { name: /^Go down into the Ironroot Pits/ })).toBeDisabled();
    await expect(below.getByRole("button", { name: /^Go down into the Ironroot Pits/ })).toHaveAttribute("title", "Once a year");
  }
});

test("v0.37: the Codex explains below and above, the god outside and the God of All Worlds", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Codex", exact: true }).click();
  await page.getByLabel("Search the Codex").fill("God of All Worlds");
  const crown = page.locator(".life-codex-entry", { hasText: "Unmake every world, life by life" }).first();
  await expect(crown).toContainText("Every world grows back at once");
  await page.getByLabel("Search the Codex").fill("Star That Eats");
  const outer = page.locator(".life-codex-entry", { hasText: "Each world's own outer god" }).first();
  await expect(outer).toContainText("Tenka, Under-Heaven: the Star That Eats");
  await page.getByLabel("Search the Codex").fill("Iron Root");
  await expect(page.locator(".life-codex-entry", { hasText: "Every world's underworld and heaven, walked alive" }).first()).toContainText("kept by the Iron Root");
});

test("v0.37: Copy playtest notes says the floors below and above, the outer god and the count toward the crown", async ({ page }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, "?life=realm");
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: "Copy playtest notes" }).click();
  const notes = await page.evaluate(() => navigator.clipboard.readText());
  expect(notes).toContain("Below & above: underworld 2/3, heaven 0/3, floors in all 2 (×1.04); outer god not beaten; worlds unmade toward the crown 3 of 10 (");
  expect(notes).toContain("God of All Worlds: no");
});

test("v0.38: you cross paths with one of the cast in their own year, and the People tab's cast shows them met", async ({ page }) => {
  await open(page, "?life=cast");
  // Sora Tenmei of Tenka is 27 in year 979: who she is, what she says, her power, and the ways to know her.
  await expect(page.getByText("You cross paths with Sora Tenmei, 27: the reigning champion, whom the gods have noticed.")).toBeVisible();
  await expect(page.getByText(/She has God-Watched Ki: ki so bright the bored gods have started to watch her\./)).toBeVisible();
  await expect(page.getByRole("button", { name: "Challenge Sora" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Walk on" })).toBeVisible();
  await expect(page.getByRole("button", { name: /teach you|under your wing/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Make a friend of Sora" }).click();
  await page.getByRole("tab", { name: /People/ }).first().click();
  const people = page.locator(".life-people");
  await expect(people.locator(".life-person").filter({ hasText: "Sora Tenmei" })).toContainText("friend");
  await page.getByRole("tab", { name: "The cast" }).click();
  const cast = page.locator(".life-cast");
  // Ryn and Sora met in this life, Nire in another (the legacy), of Tenka's forty; six of all 400 across lives.
  await expect(cast.locator(".life-cast-count")).toContainText("Met 3 of 40 in Tenka, Under-Heaven");
  await expect(cast.locator(".life-cast-count")).toContainText("6 of 400 across your lives · year 979, the Present");
  const present = cast.getByRole("region", { name: "the Present" });
  await expect(present.locator("h4")).toContainText("The Present (950 on) · your era");
  const sora = present.getByRole("listitem", { name: "Sora Tenmei" });
  await expect(sora).toContainText("proud · Met in this life · age 27");
  await expect(sora).toContainText("God-Watched Ki: Ki so bright the bored gods have started to watch her.");
  await expect(sora).toContainText("Blooms early");
  await expect(present.getByRole("listitem", { name: "Ryn Valcor" })).toContainText("Wakes at 15");
  await expect(cast.getByRole("region", { name: "the Age of Tournaments" }).getByRole("listitem", { name: "Nire Midorikawa" })).toContainText("Met in another life · born 880");
  // Nobody unmet is named: those around now are a rumour, the rest one line per era.
  await expect(cast.getByRole("region", { name: "the Age of Tournaments" }).getByRole("listitem", { name: /Someone of the Age of Tournaments: Around now/ })).toHaveCount(3);
  // A rumour beside a long card keeps its own height instead of stretching to match it (found in the 0.38 screenshots).
  const tournaments = cast.getByRole("region", { name: "the Age of Tournaments" });
  const nire = (await tournaments.getByRole("listitem", { name: "Nire Midorikawa" }).boundingBox())!;
  const rumour = (await tournaments.getByRole("listitem", { name: /Around now/ }).first().boundingBox())!;
  expect(Math.abs(rumour.y - nire.y)).toBeLessThan(2);
  expect(rumour.height).toBeLessThan(nire.height * 0.9);
  await expect(cast.getByRole("region", { name: "the Age of Martial Saints" })).toContainText("10 lived before your time");
  await expect(present).toContainText("2 are children now, 4 aren't born yet");
  await expect(cast.getByRole("region", { name: "In any age" }).getByRole("listitem")).toHaveCount(3);
  await expect(cast).not.toContainText("Kesh Varrun");
  // Back to your people.
  await page.getByRole("tab", { name: "Your people" }).click();
  await expect(page.locator(".life-cast")).toHaveCount(0);
  await expect(people.locator(".life-person").first()).toBeVisible();
});

test("v0.38: Copy playtest notes counts the cast of forty met, how they came, their fates and the soul's count", async ({ page }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, "?life=cast");
  await page.getByRole("button", { name: "Make a friend of Sora" }).click();
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: "Copy playtest notes" }).click();
  const notes = await page.evaluate(() => navigator.clipboard.readText());
  expect(notes).toMatch(/Cast of forty: met 2 of 40 here \(2 of the new cast as people: friend 2, rival 0, mentor 0, follower 0\); fates come 0, stood through 0; soul has met 6 of 400/);
});

test("v0.39: the Train tab's schools: your schools and their steps, a trial with the master, and joining one taking students", async ({ page }) => {
  await open(page, "?life=schools");
  await page.getByRole("tab", { name: /Train/ }).first().click();
  const hall = page.locator(".life-schools");
  await expect(hall.locator("h3")).toHaveText("流 Schools of Tenka, Under-Heaven");
  await expect(hall).toContainText("You're in 2 of the 3 you can keep.");
  await expect(hall).toContainText("their last steps, both at level 8, fuse into one of this world's six secret arts");
  const mine = hall.getByRole("list", { name: "Your schools" });
  const fist = mine.locator("[data-school='tenka-mountain-fist']");
  await expect(fist.locator(".life-school-status")).toHaveText("Second Form · step 2 of 5 · level 10/10");
  await expect(fist.locator(".life-school-pair")).toHaveText("Secret art: Mountain on a Point, with Hundred Points Palm.");
  await expect(fist.getByRole("list", { name: "Steps of Mountain Fist" }).locator("[aria-current='step']")).toHaveText("Second Form");
  // At its peak the hall has nothing left to teach: the trial is next.
  await expect(fist.getByRole("button", { name: "Train at Mountain Fist" })).toBeDisabled();
  await expect(fist.getByRole("button", { name: "Train at Mountain Fist" })).toHaveAttribute("title", "At its peak: take the trial for the next step");
  await expect(mine.locator("[data-school='tenka-falling-leaf'] .life-school-status")).toHaveText("Third Form · step 3 of 5 · level 6/10");
  await fist.getByRole("button", { name: "Trial for Mountain Fist: Third Form" }).click();
  // A spar, turn by turn, that nobody dies in.
  const spar = page.getByRole("dialog", { name: "Mountain Fist: the trial for Third Form" });
  await expect(spar).toContainText("Spar 稽古");
  await expect(spar).toContainText("the master of Mountain Fist");
  await spar.getByRole("button", { name: /^Auto/ }).click();
  await expect(spar).toContainText("Against the master of Mountain Fist");
  await expect(spar).toContainText("You won.");
  await clearModals(page);
  await page.getByRole("tab", { name: /Train/ }).first().click();
  // The new step starts as strong as the old one, with room to grow.
  await expect(fist.locator(".life-school-status")).toHaveText("Third Form · step 3 of 5 · level 6/10");
  await expect(fist.getByRole("button", { name: "Train at Mountain Fist" })).toBeEnabled();
  await expect(fist.getByRole("button", { name: "Trial for Mountain Fist: Fourth Form" })).toBeDisabled();
  // Three schools take students in Jade Gate City this year: join one.
  const taking = hall.getByRole("list", { name: "Taking students this year" });
  await expect(taking.locator(".life-school")).toHaveCount(3);
  await expect(taking.locator(".life-school-status").first()).toHaveText("Taking students in Jade Gate City this year");
  // Each has its own Join: one click, no question.
  await expect(taking.getByRole("button", { name: /^Join / })).toHaveCount(3);
  await expect(hall.locator(".life-school-why")).toHaveCount(0);
  await taking.getByRole("button", { name: "Join Iron Ox" }).click();
  await expect(page.locator(".life-choices")).toHaveCount(0);
  await expect(mine.locator("[data-school='tenka-iron-ox'] .life-school-status")).toHaveText("First Form · step 1 of 5 · level 1/10");
  await expect(hall).toContainText("You're in 3 of the 3 you can keep.");
  await expect(taking.locator(".life-school")).toHaveCount(2);
  for (const b of await taking.getByRole("button", { name: /^Join / }).all()) await expect(b).toBeDisabled();
  await expect(hall.locator(".life-school-why")).toHaveText("Joining: You've already joined a school this year.");
  // The schools have their own hall: the Train tab's list doesn't repeat them.
  expect(await page.locator(".life-actions [data-action]").count()).toBeGreaterThan(0);
  await expect(page.locator(".life-actions [data-action^='school:']")).toHaveCount(0);
});

test("v0.39: the Skill Book lists every ability, filters by world and source, and says how to get one and what it leads to", async ({ page }) => {
  await open(page, "?life=schools");
  await page.getByRole("tab", { name: /Skills/ }).first().click();
  await expect(page.getByRole("button", { name: "Yours" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /Skill Book/ }).click();
  await expect(page.getByRole("button", { name: /Skill Book/ })).toHaveAttribute("aria-pressed", "true");
  const book = page.getByRole("region", { name: "Skill Book" });
  await expect(book.locator(".life-book-count")).toContainText(/^技録 1186 abilities in every world\. Your soul has held \d+ of them; this life holds \d+\.$/);
  await expect(book.locator(".life-book-match")).toHaveText(/^1186 matches · \d+ of them found · showing 40$/);
  const rows = book.getByRole("list", { name: "Skill Book entries" }).locator(".life-book-row");
  await expect(rows).toHaveCount(40);
  await book.getByRole("button", { name: "Show 40 more" }).click();
  await expect(rows).toHaveCount(80);
  const filters = book.getByRole("group", { name: "Skill Book filters" });
  await filters.getByRole("combobox", { name: "World" }).selectOption("tenka");
  await filters.getByRole("combobox", { name: "Comes from" }).selectOption("school");
  await expect(book.locator(".life-book-match")).toHaveText("66 matches · 2 of them found · showing 40");
  // Rarest first: Tenka's six secret arts lead.
  await expect(rows.locator(".life-rarity").first()).toHaveText("Mythic");
  await filters.getByRole("searchbox", { name: "Find an ability" }).fill("mountain fist");
  const second = rows.filter({ hasText: "Mountain Fist: Second Form" });
  await expect(second.locator(".life-book-mark")).toHaveText("Yours · lv 10");
  await expect(rows.filter({ hasText: "Mountain Fist: Third Form" }).locator(".life-book-mark")).toHaveText("Not yet");
  await second.getByRole("button", { name: /Mountain Fist: Second Form/ }).click();
  await expect(second.getByRole("button", { name: /Mountain Fist: Second Form/ })).toHaveAttribute("aria-expanded", "true");
  await expect(second).toContainText("How to get it: Pass Mountain Fist's trial for it: First Form at level 10, age 10, Body 25 and rank 1 in Tenka, Under-Heaven.");
  await expect(second).toContainText("Leads to: Next: Mountain Fist: Third Form.");
  await expect(second).toContainText(/Catch: .+: it costs \d+ stamina each fight\./);
  const final = rows.filter({ hasText: "Mountain Fist: Final Form" });
  await final.getByRole("button", { name: /Mountain Fist: Final Form/ }).click();
  await expect(final).toContainText("Leads to: Fuses with Hundred Points Palm: Final Form into Mountain on a Point.");
  // What the soul found in other lives counts as found.
  await filters.getByRole("searchbox", { name: "Find an ability" }).fill("");
  await filters.getByRole("combobox", { name: "World" }).selectOption("valleys");
  await filters.getByRole("combobox", { name: "Show" }).selectOption("found");
  await expect(book.locator(".life-book-match")).toHaveText("3 matches · 3 of them found");
  await expect(rows.locator(".life-book-mark")).toHaveText(["Found", "Found", "Found"]);
  await book.getByRole("button", { name: "Clear filters" }).click();
  await expect(book.locator(".life-book-match")).toHaveText(/^1186 matches/);
  await expect(book.getByRole("button", { name: "Clear filters" })).toHaveCount(0);
  await filters.getByRole("searchbox", { name: "Find an ability" }).fill("zzqx nothing");
  await expect(book).toContainText("Nothing matches.");
  // Back to your own skills.
  await page.getByRole("button", { name: "Yours" }).click();
  await expect(book).toHaveCount(0);
});

test("v0.39: Copy playtest notes counts the schools, trials, steps, secret arts and the Skill Book", async ({ page }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, "?life=schools");
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: "Copy playtest notes" }).click();
  const notes = await page.evaluate(() => navigator.clipboard.readText());
  expect(notes).toMatch(/Schools \(流\): in 2 of 3 you can keep \(2 joined this life\); trials passed 3; highest step 3 of 5; last steps held 0; secret arts held 0; Skill Book: soul has held \d+ of 1186/);
});

/** Since 0.40: the second row of the Age dock (Again, pins, the watched action, Find). */
const strip = (page: Page) => dock(page).getByRole("region", { name: "Pins and Again" });

test("v0.40: pin an action from its row and use it from any tab; Again does the last action once more", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Train", exact: true }).click();
  await expect(strip(page).locator("[data-again]")).toHaveCount(0);
  await page.locator(".life-action", { hasText: "Train your body" }).click();
  await expect(dock(page).getByLabel("Action points: 4 of 5 left this year")).toBeVisible();
  await expect(strip(page).locator("[data-again]")).toHaveText(/Again: Train your body/);
  // Pin it from its row (留).
  const toggle = page.locator("[data-pin-toggle='train-body']");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  const pins = strip(page).getByRole("list", { name: "Pinned (1 of 8)" });
  await expect(pins.getByRole("button", { name: "Train your body", exact: true })).toBeVisible();
  // Used from another tab.
  await page.getByRole("tab", { name: "Story", exact: true }).click();
  await pins.getByRole("button", { name: "Train your body", exact: true }).click();
  await expect(dock(page).getByLabel("Action points: 3 of 5 left this year")).toBeVisible();
  // Again from the story.
  await strip(page).locator("[data-again]").click();
  await expect(dock(page).getByLabel("Action points: 2 of 5 left this year")).toBeVisible();
  // The dock holds eight: the ninth row's pin is off, and says why.
  await page.getByRole("tab", { name: "Train", exact: true }).click();
  const rows = page.locator(".life-tabs [data-pin-toggle]");
  for (let i = 1; i < 8; i++) await rows.nth(i).click();
  await expect(strip(page).getByRole("list", { name: "Pinned (8 of 8)" })).toBeVisible();
  await expect(rows.nth(8)).toBeDisabled();
  await expect(rows.nth(8)).toHaveAttribute("title", "The dock holds 8 pins: take one off first");
  // Off from the dock.
  await strip(page).getByRole("button", { name: "Unpin Train your body" }).click();
  await expect(strip(page).getByRole("list", { name: "Pinned (7 of 8)" })).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(rows.nth(8)).toBeEnabled();
});

test("v0.40: find anything to do: every action in every tab, with its tab, cost and why it's locked", async ({ page }) => {
  await open(page);
  await expect(dock(page)).toBeVisible();
  await page.keyboard.press("/");
  const finder = page.getByRole("dialog", { name: "Find anything to do" });
  const search = finder.getByRole("searchbox", { name: "Search every action" });
  await expect(search).toBeFocused();
  await expect(finder.locator(".life-finder-count")).toHaveText(/^(\d+) matches, the first 60 shown · \d+ of \1 actions open now, what you can do first$/);
  // Typing in the box is typing, not keys: "y" doesn't age you up.
  await search.fill("seams");
  await expect(dock(page).locator(".life-dock-age b")).toHaveText("17");
  const seams = finder.locator("[data-found]", { hasText: "Study the seams of the world" });
  await expect(finder.locator("[data-found]")).toHaveCount(1);
  await expect(seams).toContainText("Skills · 2 actions");
  await expect(seams).toContainText("Locked: You haven't seen the world's rules bend");
  await expect(seams.getByRole("button", { name: /^Do it/ })).toHaveCount(0);
  // Locked ones can be left out.
  await finder.getByRole("checkbox", { name: "Locked ones too" }).uncheck();
  await expect(finder).toContainText("Nothing matches.");
  await finder.getByRole("checkbox", { name: "Locked ones too" }).check();
  // Go to its tab.
  await seams.getByRole("button", { name: "Go to Skills for Study the seams of the world (0%)" }).click();
  await expect(finder).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Skills", exact: true })).toHaveAttribute("aria-selected", "true");
  // Enter does the first match you can do, from any tab.
  await strip(page).getByRole("button", { name: "Find anything to do" }).click();
  await search.fill("train your body");
  await search.press("Enter");
  await expect(finder).toHaveCount(0);
  await expect(dock(page).getByLabel("Action points: 4 of 5 left this year")).toBeVisible();
  await expect(strip(page).locator("[data-again]")).toHaveText(/Again: Train your body/);
  await expect(page.getByRole("tab", { name: "Skills", exact: true })).toHaveAttribute("aria-selected", "true");
});

test("v0.40: keys: Y ages up, R again, numbers switch tabs, ? lists them; never with a window open", async ({ page }) => {
  await open(page);
  await expect(dock(page).locator(".life-dock-age b")).toHaveText("17");
  await page.keyboard.press("y");
  await expect(dock(page).locator(".life-dock-age b")).toHaveText("18");
  // A question that came with the year is a window: keys wait until it's answered.
  if (await page.locator('[aria-modal="true"]').count()) {
    await page.keyboard.press("3");
    await expect(page.getByRole("tab", { name: "Story", exact: true })).toHaveAttribute("aria-selected", "true");
  }
  await clearModals(page);
  await page.keyboard.press("3");
  await expect(page.getByRole("tab", { name: "Train", exact: true })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("0");
  await expect(page.getByRole("tab", { name: "Gods", exact: true })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("1");
  await expect(page.getByRole("tab", { name: "Story", exact: true })).toHaveAttribute("aria-selected", "true");
  // R with nothing done yet does nothing; after an action, it does it again.
  await page.keyboard.press("r");
  await expect(dock(page).getByLabel(/^Action points: (\d) of \1 left this year$/)).toBeVisible();
  await page.keyboard.press("3");
  await page.locator(".life-action", { hasText: "Train your body" }).click();
  const before = await dock(page).locator("[aria-label^='Action points:']").getAttribute("aria-label");
  const left = Number(before?.match(/: (\d+) of/)?.[1]);
  await page.locator("body").press("r");
  await expect(dock(page).getByLabel(new RegExp(`^Action points: ${left - 1} of \\d+ left this year$`))).toBeVisible();
  // ? lists the keys.
  await page.keyboard.press("?");
  const keys = page.getByRole("dialog", { name: "Keys" });
  await expect(keys).toContainText("Age up a year");
  await expect(keys).toContainText("Tabs by number: 1 Story · 2 Chronicle · 3 Train");
  // With a window open, keys leave the page alone.
  await page.keyboard.press("y");
  await expect(dock(page).locator(".life-dock-age b")).toHaveText("18");
  await page.keyboard.press("Escape");
  await expect(keys).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: "Menu" }), "Esc closed the keys, it didn't open the menu").toHaveCount(0);
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.keyboard.press("y");
  await page.keyboard.press("2");
  await expect(dock(page).locator(".life-dock-age b")).toHaveText("18");
  await expect(page.getByRole("tab", { name: "Train", exact: true })).toHaveAttribute("aria-selected", "true");
});

test("v0.40: watch a locked action: the dock says what it still needs, and you're told when it opens", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Train", exact: true }).click();
  const train = page.locator(".life-action", { hasText: "Train your body" });
  // Only a locked action can be watched.
  await expect(page.locator("[data-watch-toggle='train-body']")).toHaveCount(0);
  for (let i = 0; i < 6 && (await train.isEnabled()); i++) await train.click();
  await expect(train).toBeDisabled();
  await page.locator("[data-watch-toggle='train-body']").click();
  await expect(strip(page).locator(".life-watch")).toHaveText(/Watching Train your body: No action points left this year/);
  // The name and its colon sit together: found in the 0.40 screenshots as "Train your body : No action…", the strip's
  // flex gap falling between them.
  const together = await strip(page).locator(".life-watch b").evaluate((b) => {
    const parent = b.parentElement!;
    return { flex: getComputedStyle(parent).display.includes("flex"), next: b.nextSibling?.textContent ?? "" };
  });
  expect(together).toEqual({ flex: false, next: ": No action points left this year" });
  await expect(page.locator(".life-act.watched")).toHaveCount(1);
  // A new year: points come back, it opens, you're told, and it's no longer watched.
  await dock(page).getByRole("button", { name: "Age +1 year" }).click();
  await clearModals(page);
  await expect(page.locator(".life-latest")).toContainText("Train your body is open now: you were watching for it.");
  await expect(strip(page).locator(".life-watch")).toHaveCount(0);
  await expect(page.locator(".life-act.watched")).toHaveCount(0);
});

test("v0.40: the Train tab starts with everyday training, and the story's lines run the width of the page", async ({ page }) => {
  await open(page);
  // Found by the 0.40 playtest: every story line took the bloodline card's look, its text wrapped in a 92px column.
  const line = page.locator(".life-year-block .life-line").first();
  await expect(line).toBeVisible();
  expect(await line.evaluate((el) => getComputedStyle(el).display)).toBe("block");
  expect((await line.boundingBox())!.width).toBeGreaterThan(400);
  await page.getByRole("tab", { name: "Train", exact: true }).click();
  await expect(page.locator(".life-tabs .life-action").first()).toHaveAttribute("data-action", "train-body");
  // The bloodline card keeps its own look.
  await open(page, "?life=order");
  await page.getByRole("tab", { name: "Powers", exact: true }).click();
  expect(await page.getByRole("region", { name: "Bloodline: Star-reading Eyes" }).evaluate((el) => getComputedStyle(el).display)).toBe("grid");
});

test("v0.40: Copy playtest notes says what's on the dock", async ({ page }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page);
  await page.getByRole("tab", { name: "Train", exact: true }).click();
  await page.locator(".life-action", { hasText: "Train your body" }).click();
  await page.locator("[data-pin-toggle='study']").click();
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: "Copy playtest notes" }).click();
  const notes = await page.evaluate(() => navigator.clipboard.readText());
  expect(notes).toContain("Dock (0.40): 1 of 8 pinned (study); Again train-body; watching nothing");
});
