// Admin mode, against the browser preview: one admin password, the owner's,
// built into the copy ("owner-demo-1" in the preview). Family controls keep
// a family password of their own, and ?noowner is a copy built without an
// owner password, where admin mode is off and can't be set up.
import { expect, test, type Page, type TestInfo } from "@playwright/test";

let consoleErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  consoleErrors = [];
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
  page.on("pageerror", (e) => consoleErrors.push(e.message));
});

test.afterEach(() => {
  expect(consoleErrors, "no errors in the console").toEqual([]);
});

const OWNER = "owner-demo-1";
const nav = (page: Page, name: string) => page.getByRole("navigation").getByRole("button", { name, exact: true }).click();
const section = (page: Page, name: string) => page.locator("section", { has: page.getByRole("heading", { name, exact: true }) });
const dialog = (page: Page) => page.getByRole("dialog");
const toast = (page: Page) => page.locator(".toast");

async function open(page: Page, url = "/") {
  await page.goto(url);
  await page.addStyleTag({ content: ".preview-banner { display: none }" });
}

async function shot(page: Page, info: TestInfo, state: string) {
  await page.waitForTimeout(250);
  const path = info.outputPath(`${state.replace(/[^a-z0-9]+/gi, "-")}.png`);
  await page.screenshot({ path, fullPage: true });
  await info.attach(state, { path, contentType: "image/png" });
}

async function adminMode(page: Page) {
  await nav(page, "Admin");
  await page.getByRole("tab", { name: "Admin mode" }).click();
  await expect(section(page, "Admin mode")).toBeVisible();
}

test("the owner's password is the only admin password, and the family password is Family controls' own", async ({ page }, info) => {
  await open(page);
  await adminMode(page);
  const mode = section(page, "Admin mode");
  await expect(mode).toContainText("chosen by Kakusei's owner and built into the copies they publish");
  await expect(mode).toContainText("installing Kakusei doesn't make anyone an admin");
  await shot(page, info, "admin mode locked");

  // A family password, set on this PC, doesn't open admin mode.
  await nav(page, "Family");
  await expect(page.getByRole("heading", { name: "2. Set a family password" })).toBeVisible();
  const pw = page.locator(".pw-grid input[type=password]");
  await pw.nth(0).fill("family-pass");
  await pw.nth(1).fill("family-pass");
  await page.getByRole("button", { name: "Turn on Family controls" }).click();
  await expect(toast(page)).toContainText("Family controls are on");
  await expect(page.locator(".side-admin")).toHaveCount(0);
  await adminMode(page);
  await mode.getByPlaceholder("Admin password").fill("family-pass");
  await mode.getByRole("button", { name: "Unlock" }).click();
  await expect(mode.locator(".form-error")).toHaveText("That's not the admin password.");

  // The owner's password does, for the whole app.
  await mode.getByPlaceholder("Admin password").fill(OWNER);
  await mode.getByRole("button", { name: "Unlock" }).click();
  await expect(toast(page)).toHaveText("Admin mode unlocked.");
  await expect(mode.locator(".tag")).toHaveText("Unlocked");
  await expect(page.locator(".side-admin")).toContainText("Admin unlocked");
  await shot(page, info, "admin mode unlocked");

  // ...but not Family controls: their own Lock and their own password.
  await nav(page, "Family");
  await page.locator(".page.family .head-actions").getByRole("button", { name: "Lock" }).click();
  await expect(page.getByRole("button", { name: "Forgot the family password?" })).toBeVisible();
  await page.getByPlaceholder("Family password").fill(OWNER);
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.locator(".form-error")).toHaveText("That's not the family password.");
  await page.getByPlaceholder("Family password").fill("family-pass");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByRole("tab", { name: "Rules" })).toBeVisible();
  // Admin mode stayed unlocked all along.
  await expect(page.locator(".side-admin")).toContainText("Admin unlocked");
});

test("the owner makes an owner code for a new password", async ({ page }, info) => {
  await open(page);
  await adminMode(page);
  await section(page, "For Kakusei's owner: set the admin password").getByRole("button", { name: "Make an owner code…" }).click();
  await expect(dialog(page).getByRole("heading")).toHaveText("Make an owner code");
  const fields = dialog(page).locator(".pw-grid input[type=password]");
  const make = dialog(page).getByRole("button", { name: "Make the code" });

  await fields.nth(0).fill("short");
  await fields.nth(1).fill("short");
  await make.click();
  await expect(dialog(page).locator(".form-error")).toHaveText("Use at least 10 characters: a few random words work well.");
  await fields.nth(0).fill("blue kettle orbit 42");
  await fields.nth(1).fill("blue kettle orbit 41");
  await make.click();
  await expect(dialog(page).locator(".form-error")).toHaveText("The two passwords don't match.");
  await fields.nth(1).fill("blue kettle orbit 42");
  await make.click();

  const code = dialog(page).getByLabel("Owner code");
  await expect(code).toHaveValue(/^\$argon2id\$v=19\$m=65536,t=3,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/);
  await expect(dialog(page)).toContainText("name it KAKUSEI_OWNER_HASH and paste the code");
  await expect(dialog(page)).toContainText("Until copies update, they keep the one they have.");
  await expect(dialog(page)).not.toContainText("blue kettle");
  await shot(page, info, "owner code");
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await expect(dialog(page)).toHaveCount(0);

  // Making a code doesn't change this copy: the built-in password still opens it.
  await section(page, "Admin mode").getByPlaceholder("Admin password").fill("blue kettle orbit 42");
  await section(page, "Admin mode").getByRole("button", { name: "Unlock" }).click();
  await expect(section(page, "Admin mode").locator(".form-error")).toHaveText("That's not the admin password.");
});

test("a copy built without an owner password has admin mode off, with no way to set it up", async ({ page }, info) => {
  await open(page, "/?noowner");
  await adminMode(page);
  await expect(section(page, "Admin mode")).toContainText(
    "Admin mode is off: this copy of Kakusei was built without the owner's admin password, so the built-in emulator, cheats, mods, creatures and the save editor can't be unlocked.",
  );
  await expect(section(page, "Admin mode").getByPlaceholder("Admin password")).toHaveCount(0);
  await shot(page, info, "no owner password");

  await nav(page, "Retro games");
  await section(page, "Your games").getByRole("button", { name: "Choose games folder" }).click();
  await expect(section(page, "Kakusei's window")).toContainText("This copy was built without one, so admin mode is off.");
  await page.getByRole("button", { name: "Cheats for Goodboy Galaxy (Demo)" }).click();
  await expect(dialog(page)).toContainText("It can't be set up on this PC: only Kakusei's owner can, in the copies they publish.");
  await expect(dialog(page).getByLabel("Admin password")).toHaveCount(0);
  await expect(dialog(page).getByRole("button", { name: "Open Family controls" })).toHaveCount(0);
  await dialog(page).getByRole("button", { name: "Cancel" }).click();

  // Family controls still work with their own password.
  const row = section(page, "Kakusei's window").getByLabel("Built-in emulator");
  await row.getByRole("button", { name: "Turn on…" }).click();
  await expect(dialog(page)).toContainText("so the built-in emulator can't be turned on or off");
  await dialog(page).getByRole("checkbox").check();
  await expect(dialog(page).getByRole("button", { name: "Turn on", exact: true })).toBeDisabled();
  await dialog(page).getByRole("button", { name: "Cancel" }).click();

  await nav(page, "Family");
  const pw = page.locator(".pw-grid input[type=password]");
  await pw.nth(0).fill("family-pass");
  await pw.nth(1).fill("family-pass");
  await page.getByRole("button", { name: "Turn on Family controls" }).click();
  await expect(toast(page)).toContainText("Family controls are on");
  await expect(page.locator(".side-admin")).toHaveCount(0);
});
