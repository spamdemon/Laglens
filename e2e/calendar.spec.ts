// v0.17 Calendar, against the browser preview (src/calendar/demo.ts). The
// clock is set to Tuesday 22 December 2026, 9:00, so the sample plans fall on
// known days: Science project today at 10:00, a private talk at 16:00, the
// dentist tomorrow at 15:00, football on Tuesdays and Thursdays.
import { expect, test, type Page } from "@playwright/test";

const NOW = "2026-12-22T09:00:00";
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
  await page.clock.install({ time: new Date(NOW) });
  await page.goto(`/${query}`);
  await page.addStyleTag({ content: ".preview-banner { display: none }" });
  await page.getByRole("navigation").getByRole("button", { name: "Calendar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Calendar", exact: true })).toBeVisible();
}
const panel = (page: Page) => page.locator(".cal-panel");
const toast = (page: Page) => page.locator(".toast");
const dialog = (page: Page) => page.getByRole("dialog");
/** A day of this month in the month view. */
const cell = (page: Page, n: number) => page.locator(".cal-cell:not(.out)").filter({ has: page.locator(".cal-num", { hasText: new RegExp(`^${n}$`) }) });

async function unlockHere(page: Page, scope = panel(page)) {
  await scope.getByLabel("Journal password").fill("kakusei-demo");
  await scope.getByRole("button", { name: /^Unlock/ }).click();
}

test("the month shows the sample plans; a private event keeps its name in the Journal", async ({ page }) => {
  await open(page);
  await expect(page.locator(".cal-title")).toHaveText("December 2026");
  await expect(cell(page, 23)).toContainText("Dentist");
  await expect(cell(page, 24)).toContainText("Football practice");
  await expect(panel(page).getByRole("heading", { name: "Today" })).toBeVisible();
  await expect(panel(page)).toContainText("Science project");
  await expect(panel(page)).toContainText("Private event");
  await expect(page.getByText("counsellor")).toHaveCount(0);
  await expect(page.locator(".cal-mood")).toHaveCount(0);

  await unlockHere(page);
  await expect(panel(page)).toContainText("Talk with the counsellor");
  await expect(panel(page)).toContainText("School, room 14");
  await expect(page.locator(".cal-mood").first()).toBeVisible();
  await expect(panel(page).getByRole("button", { name: /Second boss, finally/ })).toBeVisible();

  await panel(page).getByRole("button", { name: "Lock the journal" }).click();
  await expect(panel(page)).toContainText("Private event");
  await expect(page.getByText("counsellor")).toHaveCount(0);
  await expect(page.locator(".cal-mood")).toHaveCount(0);
});

test("make, change, delete, put back and delete an event for good", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "New event" }).click();
  await expect(dialog(page).getByLabel("Start time")).toHaveValue("10:00");
  await dialog(page).getByLabel("Name", { exact: true }).fill("Piano lesson");
  await dialog(page).getByLabel("Start time").fill("13:00");
  await expect(dialog(page).getByLabel("End time")).toHaveValue("14:00");
  await expect(dialog(page).getByRole("button", { name: /Remove reminder: 10 minutes before/ })).toBeVisible();
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(toast(page)).toContainText("Saved “Piano lesson” for today.");
  await expect(panel(page)).toContainText("Piano lesson");
  await expect(cell(page, 22)).toContainText("Piano lesson");

  await panel(page).getByRole("button", { name: /Piano lesson/ }).click();
  await dialog(page).getByLabel("Name", { exact: true }).fill("Piano exam");
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(toast(page)).toContainText("Saved “Piano exam” for today.");

  await panel(page).getByRole("button", { name: /Piano exam/ }).click();
  await dialog(page).getByRole("button", { name: "Delete" }).click();
  await expect(toast(page)).toContainText("Moved “Piano exam” to the Trash.");
  await expect(panel(page)).not.toContainText("Piano exam");

  await page.getByRole("button", { name: "Trash (1)" }).click();
  await dialog(page).getByRole("button", { name: "Put back" }).click();
  await expect(toast(page)).toContainText("Put “Piano exam” back in the calendar.");
  await dialog(page).getByRole("button", { name: "Close" }).click();
  await expect(panel(page)).toContainText("Piano exam");

  await panel(page).getByRole("button", { name: /Piano exam/ }).click();
  await dialog(page).getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Trash (1)" }).click();
  await dialog(page).getByRole("button", { name: "Delete for good" }).click();
  await dialog(page).getByRole("button", { name: "Sure? Delete" }).click();
  await expect(toast(page)).toContainText("Deleted “Piano exam” for good.");
  await expect(dialog(page)).toContainText("The Trash is empty.");
});

test("a repeat on two weekdays, four times, with one day skipped and put back", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "New event" }).click();
  await dialog(page).getByLabel("Name", { exact: true }).fill("Swimming");
  await dialog(page).getByLabel("Repeats").selectOption("weekly");
  await expect(dialog(page).getByRole("button", { name: "Tue", pressed: true })).toBeVisible();
  await dialog(page).getByRole("button", { name: "Thu", pressed: false }).click();
  await dialog(page).getByLabel("Stops").selectOption("count");
  await dialog(page).getByLabel("Times").fill("4");
  await expect(dialog(page)).toContainText("Every week on Tue and Thu, 4 times.");
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(toast(page)).toContainText("Saved “Swimming”");
  const swims = page.locator(".cal-chip", { hasText: "Swimming" });
  await expect(swims).toHaveCount(4);
  for (const d of [22, 24, 29, 31]) await expect(cell(page, d)).toContainText("Swimming");

  await cell(page, 24).locator(".cal-chip", { hasText: "Swimming" }).click();
  await dialog(page).getByRole("button", { name: "Skip Thu, Dec 24 only" }).click();
  await expect(toast(page)).toContainText("“Swimming” is skipped on Thu, Dec 24.");
  // The 4 times count the skipped day, as other calendars do.
  await expect(swims).toHaveCount(3);

  await cell(page, 22).locator(".cal-chip", { hasText: "Swimming" }).click();
  await dialog(page).getByRole("button", { name: /Thu, Dec 24 ✕/ }).click();
  await expect(dialog(page).getByRole("button", { name: /Thu, Dec 24 ✕/ })).toHaveCount(0);
  await dialog(page).getByRole("button", { name: "Cancel" }).click();
  await expect(swims).toHaveCount(4);
});

test("a private event needs the Journal, and its words stay out of exports", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "New event" }).click();
  const priv = dialog(page).getByRole("checkbox", { name: /Private/ });
  await expect(priv).toBeDisabled();
  await unlockHere(page, dialog(page));
  await expect(priv).toBeEnabled();
  await dialog(page).getByLabel("Name", { exact: true }).fill("Doctor");
  await priv.check();
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(toast(page)).toContainText("Saved “Doctor” for today.");
  await expect(panel(page)).toContainText("Doctor");

  await page.getByRole("button", { name: "Export" }).click();
  await expect(toast(page)).toContainText("Saved Kakusei calendar.ics. 2 private events were left out: they stay in your Journal.");

  await panel(page).getByRole("button", { name: "Lock the journal" }).click();
  await expect(panel(page).locator(".cal-row-title", { hasText: "Private event" })).toHaveCount(2);
  await expect(page.getByText("Doctor")).toHaveCount(0);

  // Opened while locked: no words, but it can still be deleted.
  await panel(page).getByRole("button", { name: /Private event/ }).first().click();
  await expect(dialog(page)).toContainText("This event is private");
  await expect(dialog(page).getByRole("button", { name: "Save" })).toBeDisabled();
  await expect(dialog(page).getByRole("button", { name: "Delete" })).toBeEnabled();
});

test("the calendar and the Journal open each other", async ({ page }) => {
  await open(page, "?journal=open");
  await page.getByRole("button", { name: /^Sunday, December 20/ }).click();
  await expect(panel(page).getByRole("heading", { name: "Sunday, December 20" })).toBeVisible();
  await panel(page).getByRole("button", { name: "Write about Cinema with Dad" }).click();
  await expect(page.locator(".journal-title")).toHaveValue("Cinema with Dad");
  await expect(page.locator(".journal-day input")).toHaveValue("2026-12-20");

  const today = page.getByLabel("Today on your calendar");
  await expect(today).toContainText("Science project");
  await expect(today).toContainText("Talk with the counsellor");
  await today.getByRole("button", { name: "Open the calendar" }).click();
  await expect(page.getByRole("heading", { name: "Calendar", exact: true })).toBeVisible();
  await expect(panel(page).getByRole("heading", { name: "Today" })).toBeVisible();
});

test("a reminder pops up in the corner, snoozes and goes", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "New event" }).click();
  await dialog(page).getByLabel("Name", { exact: true }).fill("Call Gran");
  await dialog(page).getByLabel("Start time").fill("09:12");
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(toast(page)).toContainText("Saved “Call Gran”");
  await expect(page.locator(".cal-reminder")).toHaveCount(0);

  await page.clock.fastForward("02:30");
  const card = page.locator(".cal-reminder", { hasText: "Call Gran" });
  await expect(card).toContainText(/In (9|10) minutes, at 9:12/);
  await card.getByRole("button", { name: "5 min", exact: true }).click();
  await expect(card).toHaveCount(0);
  await page.clock.fastForward("05:10");
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Dismiss the reminder for Call Gran" }).click();
  await expect(card).toHaveCount(0);
});

test("settings: the week's first day, and the Journal on or off the calendar", async ({ page }) => {
  await open(page, "?journal=open");
  await expect(page.locator(".cal-weekdays span").first()).toHaveText("Sun");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await dialog(page).getByLabel("Weeks start on").selectOption("0");
  await dialog(page).getByRole("switch", { name: /Show the Journal on the calendar/ }).uncheck();
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(toast(page)).toContainText("Calendar settings saved.");
  await expect(page.locator(".cal-weekdays span").first()).toHaveText("Mon");
  await expect(page.locator(".cal-mood")).toHaveCount(0);
  await expect(panel(page)).toContainText("Journal entries are hidden on the calendar.");
  // Private events still show their names: the Journal is open.
  await expect(panel(page)).toContainText("Talk with the counsellor");
});

test("week, day, year and coming up", async ({ page }) => {
  await open(page, "?journal=open");
  await page.getByRole("tab", { name: "Week" }).click();
  await expect(page.locator(".cal-title")).toHaveText("December 20 – 26, 2026");
  await expect(page.locator(".cal-block", { hasText: "Science project" })).toBeVisible();
  await expect(page.locator(".cal-now")).toHaveCount(1);
  await page.getByRole("tab", { name: "Day" }).click();
  await expect(page.locator(".cal-title")).toHaveText("Tuesday, December 22");
  await page.getByRole("button", { name: "Next day" }).click();
  await expect(page.locator(".cal-block", { hasText: "Dentist" })).toBeVisible();
  await page.getByRole("tab", { name: "Year" }).click();
  await expect(page.locator(".cal-title")).toHaveText("2026");
  await expect(page.locator(".cal-legend")).toContainText("Great");
  await expect(page.locator(".cal-mini-day.mood-5").first()).toBeVisible();
  await page.getByRole("button", { name: /^Wednesday, December 23/ }).click();
  await expect(page.getByRole("tab", { name: "Day", selected: true })).toBeVisible();
  await page.getByRole("tab", { name: "Coming up" }).click();
  const tomorrow = page.locator(".cal-upcoming section", { has: page.getByRole("heading", { name: /^Tomorrow/ }) });
  await expect(tomorrow).toContainText("Dentist");
  await expect(tomorrow).toContainText("High Street Dental");
});

test("bring in a calendar file, and an empty calendar says how", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Import" }).click();
  await expect(toast(page)).toContainText("Calendar file brought in: 2 added.");
  await expect(cell(page, 28)).toContainText("Parents' evening");
  await page.getByRole("button", { name: "Import" }).click();
  await expect(toast(page)).toContainText("Nothing new in that calendar file");

  await open(page, "?calendar=empty");
  await expect(page.getByText("Your calendar is empty.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Export" })).toBeDisabled();
});
