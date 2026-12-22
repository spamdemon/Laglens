// v0.13 "Make it yours", against the browser preview: Looks (themes, a
// shared look, your own picture, reset with undo), Music from your own files
// (play, playlists) and Spotify (set-up, sign-in, playing, playlists).
import { expect, test, type Page } from "@playwright/test";

let consoleErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  consoleErrors = [];
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
  page.on("pageerror", (e) => consoleErrors.push(e.message));
  await page.goto("/");
  await page.addStyleTag({ content: ".preview-banner { display: none }" });
});

test.afterEach(() => {
  expect(consoleErrors, "no errors in the console").toEqual([]);
});

const nav = (page: Page, name: string) => page.getByRole("navigation").getByRole("button", { name, exact: true }).click();
const toast = (page: Page) => page.locator(".toast");
const root = (page: Page) => page.locator("html");
const theme = (page: Page, name: string) => page.locator(".theme-card", { hasText: name });
const accent = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim().toLowerCase());

test("a theme changes the whole app, and a shared look can be tried and undone", async ({ page }) => {
  await nav(page, "Looks");
  await expect(root(page)).toHaveAttribute("data-theme", "crimson");

  await theme(page, "Neon").click();
  await expect(theme(page, "Neon")).toHaveAttribute("aria-pressed", "true");
  await expect(root(page)).toHaveAttribute("data-theme", "neon");
  // Every page picks it up, not only Looks.
  await nav(page, "Scan");
  await expect(root(page)).toHaveAttribute("data-theme", "neon");
  await nav(page, "Looks");

  await page.getByRole("button", { name: "Import a look…" }).click();
  await expect(page.getByRole("status").filter({ hasText: 'You\'re trying "Night drive"' })).toBeVisible();
  await expect.poll(() => accent(page)).toBe("#ff2bd6");
  await page.getByRole("button", { name: "Go back" }).click();
  await expect.poll(() => accent(page)).not.toBe("#ff2bd6");
  await expect(theme(page, "Neon")).toHaveAttribute("aria-pressed", "true");
});

test("v0.15 themes bring their own buttons, panels and font, and each can be changed on its own", async ({ page }) => {
  await nav(page, "Looks");
  await expect(root(page)).toHaveAttribute("data-buttons", "blade");
  await expect(root(page)).toHaveAttribute("data-panels", "plain");
  await expect(root(page)).toHaveAttribute("data-font", "mincho");

  await theme(page, "Hologram").click();
  await expect(root(page)).toHaveAttribute("data-theme", "hologram");
  await expect(root(page)).toHaveAttribute("data-buttons", "glass");
  await expect(root(page)).toHaveAttribute("data-panels", "glass");
  await expect(root(page)).toHaveAttribute("data-font", "tech");

  const buttons = page.getByRole("radiogroup", { name: "Buttons" });
  await buttons.getByRole("radio", { name: /^Blade/ }).click();
  await expect(buttons.getByRole("radio", { name: /^Blade/ })).toHaveAttribute("aria-checked", "true");
  await expect(root(page)).toHaveAttribute("data-buttons", "blade");
  await page.getByRole("switch", { name: /Glass panels/ }).uncheck();
  await expect(root(page)).toHaveAttribute("data-panels", "plain");
  await page.getByRole("radiogroup", { name: "Font" }).getByRole("radio", { name: /^Classic/ }).click();
  await expect(root(page)).toHaveAttribute("data-font", "classic");
  // The theme itself stays chosen; only those parts changed.
  await expect(root(page)).toHaveAttribute("data-theme", "hologram");

  // The three new wallpapers can be picked like the others.
  for (const scene of ["Crimson eclipse", "Lantern rain", "Ensō moon"]) {
    await page.getByRole("button", { name: scene }).click();
    await expect(page.getByRole("button", { name: scene })).toHaveAttribute("aria-pressed", "true");
  }

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(root(page)).toHaveAttribute("data-buttons", "blade");
  await expect(root(page)).toHaveAttribute("data-font", "mincho");
});

test("v0.18: Crimson is Kakusei's own look, with Japanese themes, wallpapers and reading fonts", async ({ page }) => {
  await nav(page, "Looks");
  // Crimson comes first and is on from the start; the old look is still there as Aurora.
  await expect(page.locator(".theme-card").first()).toContainText("Crimson");
  await expect(theme(page, "Crimson")).toHaveAttribute("aria-pressed", "true");
  await expect(theme(page, "Aurora")).toBeVisible();
  await expect.poll(() => accent(page)).toBe("#ff2e43");

  // Each new theme brings its own wallpaper, font and buttons.
  for (const [name, id, scene, font] of [
    ["Shrine", "shrine", "Torii in the mist", "mincho"],
    ["Higanbana", "higanbana", "Spider lilies", "book"],
    ["Momiji", "momiji", "Maple fall", "study"],
    ["Red sun", "redsun", "Red sun, wave scales", "mincho"],
  ]) {
    await theme(page, name).click();
    await expect(root(page)).toHaveAttribute("data-theme", id);
    await expect(root(page)).toHaveAttribute("data-font", font);
    await expect(page.getByRole("button", { name: scene, exact: true })).toHaveAttribute("aria-pressed", "true");
  }

  // The study fonts, for the whole app and for long reading on its own.
  const fonts = page.getByRole("radiogroup", { name: "Font", exact: true });
  await fonts.getByRole("radio", { name: /^Clear/ }).click();
  await expect(root(page)).toHaveAttribute("data-font", "clear");
  const reading = page.getByRole("radiogroup", { name: "Reading text" });
  await expect(reading.getByRole("radio", { name: /^Same as the app/ })).toHaveAttribute("aria-checked", "true");
  await reading.getByRole("radio", { name: /^Book/ }).click();
  await expect(root(page)).toHaveAttribute("data-reading", "book");
  await expect(root(page)).toHaveAttribute("data-font", "clear");
  // Ask's answers pick up the reading font; the rest of the app keeps its own.
  await nav(page, "Ask Kakusei");
  const read = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--font-read"));
  expect(read).toContain("Literata");
  const body = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
  expect(body).toContain("Atkinson Hyperlegible");

  // Reset brings back Crimson and the app's own reading font.
  await nav(page, "Looks");
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(root(page)).toHaveAttribute("data-theme", "crimson");
  await expect(root(page)).toHaveAttribute("data-reading", "app");
});

test("your own picture as the wallpaper, and Reset can be undone", async ({ page }) => {
  await nav(page, "Looks");
  // With nothing chosen before, "Your picture or video" asks for one straight away.
  await page.getByRole("radio", { name: "Your picture or video" }).click();
  await expect(page.getByRole("radio", { name: "Your picture or video" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("button", { name: "A picture you chose" })).toHaveCount(1);
  await expect(root(page)).toHaveAttribute("data-wallpaper", "on");

  // A second picture puts the first aside in Recent instead of losing it.
  await page.getByRole("button", { name: "Choose a picture or video…" }).click();
  await expect(page.getByRole("button", { name: "A picture you chose" })).toHaveCount(2);

  await theme(page, "Sakura").click();
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Back to Kakusei's own look." })).toBeVisible();
  await expect(root(page)).toHaveAttribute("data-theme", "crimson");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(root(page)).toHaveAttribute("data-theme", "sakura");
  await expect(page.getByRole("radio", { name: "Your picture or video" })).toHaveAttribute("aria-checked", "true");
});

test("music from your own files plays, and goes into a playlist you make", async ({ page }) => {
  await nav(page, "Music");
  await expect(page.getByRole("tab", { name: "On this PC" })).toHaveAttribute("aria-selected", "true");

  await page.getByRole("button", { name: "Play Awakening" }).click();
  const bar = page.getByRole("region", { name: "Music player" });
  await expect(bar).toContainText("Awakening");
  await expect(bar.getByRole("button", { name: "Pause" })).toBeVisible();

  await page.getByLabel("Add Neon Drive to a playlist").selectOption("new");
  await page.getByRole("dialog").getByLabel("Name").fill("Raid night");
  await page.getByRole("button", { name: "Make it" }).click();
  await expect(toast(page)).toContainText('Made "Raid night" with that song.');
  await expect(page.getByRole("heading", { name: "Raid night" })).toBeVisible();
  await expect(page.locator(".track-main strong")).toHaveText(["Neon Drive"]);

  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete playlist" }).click();
  await expect(toast(page)).toContainText('Deleted the playlist "Raid night". Its songs are still in your music.');
  await expect(page.getByRole("heading", { name: "All songs" })).toBeVisible();

  // The player bar stays while you go to other pages.
  await nav(page, "Scan");
  await expect(bar).toContainText("Awakening");
  await bar.getByRole("button", { name: "Stop and close the player" }).click();
  await expect(bar).toHaveCount(0);
});

test("Spotify: set up, sign in, play, change a playlist, disconnect", async ({ page }) => {
  await nav(page, "Music");
  await page.getByRole("tab", { name: "Spotify" }).click();
  await expect(page.getByRole("heading", { name: "Link your Spotify" })).toBeVisible();
  await expect(page.locator(".spotify-steps")).toContainText("http://127.0.0.1:43821/callback");

  const id = page.getByLabel("Spotify Client ID");
  await id.fill("not-a-client-id");
  await expect(page.getByText("A Client ID is 32 letters and numbers.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
  await id.fill("0A1B2C3D4E5F60718293A4B5C6D7E8F9");
  await page.getByRole("button", { name: "Save" }).click();

  await page.getByRole("checkbox", { name: /old enough to agree to Spotify's terms/ }).check();
  await page.getByRole("button", { name: "Connect Spotify" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Waiting for you in the browser" })).toBeVisible();
  await expect(toast(page)).toContainText("Connected to Spotify as Demo listener.");
  await expect(page.locator(".spotify-account")).toContainText("Signed in as Demo listener");

  // Spotify plays; Kakusei's own player stops for it.
  await page.getByRole("tab", { name: "On this PC" }).click();
  await page.getByRole("button", { name: "Play Sakura Rain" }).click();
  await page.getByRole("tab", { name: "Spotify" }).click();
  await page.getByRole("button", { name: "Play Glass Keys on Spotify" }).click();
  await expect(page.locator(".spotify-now")).toContainText("Glass Keys");
  await expect(page.getByRole("button", { name: "Spotify: pause" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Music player" }).getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Spotify: next song" }).click();
  await expect(page.locator(".spotify-now")).toContainText("Soft Reset");

  // Find a song and put it in one of your playlists.
  await page.getByRole("button", { name: "Find songs" }).click();
  await page.getByLabel("Search Spotify").fill("critical");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByLabel("Add Critical Hit to a Spotify playlist").selectOption({ label: "Add to Late-night coding" });
  await expect(toast(page)).toContainText('Added "Critical Hit" to Late-night coding on Spotify.');
  const lateNight = page.locator(".spotify-nav", { hasText: "Late-night coding" });
  await expect(lateNight.locator(".count")).toHaveText("7");

  // Taking a song out asks first: Kakusei can't undo it on Spotify.
  await lateNight.click();
  await page.getByRole("button", { name: "Take Critical Hit out of Late-night coding" }).click();
  await expect(page.getByRole("dialog")).toContainText("Kakusei can't undo it for you");
  await page.getByRole("button", { name: "Take it out" }).click();
  await expect(toast(page)).toContainText('Took "Critical Hit" out of Late-night coding on Spotify.');
  await expect(lateNight.locator(".count")).toHaveText("6");

  // Someone else's playlist can be played but not changed.
  await page.locator(".spotify-nav", { hasText: "Loading screen lo-fi" }).click();
  await expect(page.getByText("By Kai")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Take .* out of/ })).toHaveCount(0);

  await page.getByRole("button", { name: "Disconnect" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Disconnect" }).click();
  await expect(toast(page)).toContainText("Disconnected from Spotify.");
  await expect(page.getByRole("button", { name: "Connect Spotify" })).toBeVisible();
});
