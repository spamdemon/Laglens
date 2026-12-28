// Guards for the privacy promises in PRIVACY.md: Kakusei's window loads
// nothing from the internet on its own (no remote fonts, scripts, analytics or
// session replay), and no tracking package can slip in through a dependency.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

// Packages that send what people do somewhere else: analytics, session
// replay, heatmaps, error reporting to a third party.
const TRACKERS = [
  "react-ga", "react-ga4", "ga-4-react", "gtag", "@analytics/", "analytics",
  "@segment/", "mixpanel", "mixpanel-browser", "amplitude-js", "@amplitude/",
  "posthog-js", "posthog-node", "@sentry/", "logrocket", "@fullstory/",
  "fullstory", "hotjar", "@hotjar/", "react-hotjar", "@datadog/browser-rum",
  "@datadog/browser-logs", "rrweb", "@rrweb/", "smartlook-client", "heap-api",
  "@microsoft/clarity", "@vercel/analytics", "@vercel/speed-insights",
  "plausible-tracker", "firebase", "@firebase/", "mouseflow", "@openreplay/",
  "openreplay", "@highlight-run/", "highlight.run", "@bugsnag/", "@newrelic/",
  "@splitbee/", "@umami/", "pendo", "@intercom/", "@hubspot/",
];
const isTracker = (name: string) =>
  TRACKERS.some((t) => (t.endsWith("/") ? name.startsWith(t) : name === t));

test("no analytics, session replay or tracking package anywhere in the app", () => {
  const lock = JSON.parse(read("package-lock.json")) as { packages: Record<string, unknown> };
  const names = Object.keys(lock.packages)
    .filter((k) => k.includes("node_modules/"))
    .map((k) => k.slice(k.lastIndexOf("node_modules/") + "node_modules/".length));
  expect(names.length).toBeGreaterThan(50);
  expect(names.filter(isTracker)).toEqual([]);

  const crates = [...read("Cargo.lock").matchAll(/^name = "([^"]+)"/gm)].map((m) => m[1]);
  expect(crates.length).toBeGreaterThan(50);
  expect(crates.filter((c) => /^(sentry|bugsnag|datadog|newrelic|segment|mixpanel|amplitude|posthog|rudderstack|opentelemetry-otlp)/.test(c))).toEqual([]);
});

test("the window's security policy blocks remote scripts, fonts and connections", () => {
  const conf = JSON.parse(read("src-tauri/tauri.conf.json"));
  const csp: string = conf.app.security.csp;
  const directives = Object.fromEntries(
    csp.split(";").map((d) => d.trim()).filter(Boolean).map((d) => {
      const [name, ...sources] = d.split(/\s+/);
      return [name, sources];
    }),
  ) as Record<string, string[]>;
  const remote = (s: string) => /^(https?:|wss?:|\*|data:|blob:)/.test(s) && !/^http:\/\/(ipc|asset)\.localhost$/.test(s);

  // Scripts, fonts, connections and frames all fall back to default-src: this PC only.
  expect(directives["default-src"].filter(remote)).toEqual([]);
  for (const d of ["script-src", "script-src-elem", "font-src", "connect-src", "frame-src", "worker-src", "object-src", "form-action"]) {
    expect(directives[d], `${d} isn't widened`).toBeUndefined();
  }
  expect(csp).not.toContain("unsafe-eval");
  expect(directives["style-src"].filter(remote)).toEqual([]);
  expect(directives["media-src"].filter((s) => s !== "blob:").filter(remote)).toEqual([]);
  // The only remote images: Spotify's cover art, shown once someone links Spotify.
  expect(directives["img-src"].filter((s) => /^https:/.test(s))).toEqual([
    "https://i.scdn.co",
    "https://mosaic.scdn.co",
    "https://*.spotifycdn.com",
  ]);

  // Fonts are bundled, not loaded from Google or anyone else.
  const css = read("src/styles.css") + read("index.html");
  expect(css).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com|use\.typekit|fonts\.bunny/);
});

test("going through every page makes no request off this PC", async ({ page }) => {
  const off: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (["data:", "blob:", "about:"].includes(url.protocol)) return;
    if (!["localhost", "127.0.0.1"].includes(url.hostname)) off.push(r.url());
  });
  page.on("websocket", (ws) => off.push(ws.url()));

  await page.goto("/?journal=open");
  await page.addStyleTag({ content: ".preview-banner { display: none }" });
  const nav = page.getByRole("navigation");
  await expect(nav.getByRole("button", { name: "Calendar", exact: true })).toBeVisible();
  const pages = await nav.getByRole("button").allTextContents();
  expect(pages.length).toBeGreaterThan(15);
  for (const name of pages) {
    await nav.getByRole("button", { name: name.trim(), exact: true }).click();
    await page.waitForTimeout(150);
  }
  await page.waitForLoadState("networkidle");

  expect(off).toEqual([]);
  // Nothing on the page points at a remote script or stylesheet either.
  const remoteTags = await page.evaluate(() =>
    [...document.querySelectorAll("script[src], link[href]")]
      .map((e) => e.getAttribute("src") ?? e.getAttribute("href") ?? "")
      .map((u) => new URL(u, location.href))
      .filter((u) => u.host !== location.host)
      .map((u) => u.href),
  );
  expect(remoteTags).toEqual([]);
});

test("linking an account at another company waits for the age box", async ({ page }) => {
  await page.goto("/");
  await page.addStyleTag({ content: ".preview-banner { display: none }" });
  const nav = (name: string) => page.getByRole("navigation").getByRole("button", { name, exact: true }).click();
  const toast = page.locator(".toast");

  // Ask Kakusei: Anthropic keys are for adults.
  await nav("Ask Kakusei");
  await page.getByLabel("Anthropic API key").fill("sk-ant-demo-0123456789");
  const saveAsk = page.getByRole("button", { name: "Save key" });
  await expect(saveAsk).toBeDisabled();
  const adult = page.getByRole("checkbox", { name: /This key belongs to an adult \(18 or over\)/ });
  await expect(adult).not.toBeChecked();
  await adult.check();
  await saveAsk.click();
  await expect(toast).toContainText("Key saved. Ask away!");

  // Roblox: old enough for Roblox's terms, or a parent agreed.
  await nav("My game");
  await page.getByRole("tab", { name: "API key" }).click();
  await page.getByPlaceholder("Paste the key").fill("demo-roblox-key-0123456789");
  const saveRoblox = page.getByRole("button", { name: "Save key" });
  await expect(saveRoblox).toBeDisabled();
  await page.getByRole("checkbox", { name: /old enough to agree to Roblox's terms/ }).check();
  await expect(saveRoblox).toBeEnabled();

  // Spotify: the same before Kakusei signs in.
  await nav("Music");
  await page.getByRole("tab", { name: "Spotify" }).click();
  await page.getByLabel("Spotify Client ID").fill("0A1B2C3D4E5F60718293A4B5C6D7E8F9");
  await page.getByRole("button", { name: "Save" }).click();
  const connect = page.getByRole("button", { name: "Connect Spotify" });
  await expect(connect).toBeDisabled();
  await page.getByRole("checkbox", { name: /old enough to agree to Spotify's terms/ }).check();
  await expect(connect).toBeEnabled();
});

test("Your data: what's kept, what goes, and deleting it all starts fresh", async ({ page }) => {
  await page.goto("/");
  await page.addStyleTag({ content: ".preview-banner { display: none }" });
  await page.getByRole("navigation").getByRole("button", { name: "Calendar", exact: true }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("kakusei.page"))).toBe("calendar");

  await page.getByRole("button", { name: "Your data" }).click();
  const dialog = page.getByRole("dialog", { name: "Your data" });
  const groups = dialog.getByRole("list", { name: "What Kakusei keeps" });
  await expect(groups.getByRole("listitem")).toHaveCount(13);
  await expect(groups.getByRole("listitem").filter({ hasText: /^Chess/ })).toContainText("Your chess game in progress and the record of games you finished.");
  await expect(groups.getByRole("listitem").filter({ hasText: /^Auto clicker/ })).toContainText("your recordings of mouse and keys (encrypted so only your Windows account can read them)");
  await expect(groups.getByRole("listitem").first()).toContainText("Games");
  await expect(groups.getByRole("listitem").filter({ hasText: /^Saved keys/ })).toContainText("3 KB");
  await expect(dialog.locator(".data-total")).toContainText("in 327 files");

  await dialog.getByRole("button", { name: "Delete everything…" }).click();
  await expect(dialog.locator(".data-warnings")).toContainText("Your Journal, with its backups.");
  await expect(dialog.locator(".data-warnings")).toContainText("This PC stops checking in to My devices");
  const go = dialog.getByRole("button", { name: "Delete everything and close Kakusei" });
  await dialog.getByLabel("Type DELETE to confirm").fill("delete");
  await expect(go).toBeDisabled();
  await dialog.getByRole("button", { name: "Keep my data" }).click();
  await expect(go).toHaveCount(0);

  await dialog.getByRole("button", { name: "Delete everything…" }).click();
  await dialog.getByLabel("Type DELETE to confirm").fill("DELETE");
  await go.click();
  await expect(page.getByRole("dialog", { name: "Your data is deleted" })).toContainText("Deleted 51 MB in 327 files. Kakusei is closing now.");
  // The preview starts over instead of closing: the window's storage is empty, so it opens on Scan.
  await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 10_000 });
  await expect(page.getByRole("navigation").getByRole("button", { name: "Scan", exact: true })).toHaveClass(/active/);
  expect(await page.evaluate(() => localStorage.getItem("kakusei.page"))).toBeNull();
});

test("Your data: family controls have to be turned off before deleting", async ({ page }) => {
  await page.goto("/?family");
  await page.addStyleTag({ content: ".preview-banner { display: none }" });
  await page.getByRole("button", { name: "Your data" }).click();
  const dialog = page.getByRole("dialog", { name: "Your data" });
  await expect(dialog).toContainText("Family controls are on.");
  await expect(dialog.getByRole("button", { name: "Delete everything…" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Open Family" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Family controls", exact: true })).toBeVisible();
});
