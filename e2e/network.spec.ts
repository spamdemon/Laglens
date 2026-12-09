// The Network page's route check and VPN card against the browser preview's
// sample connection. Each test walks one flow, checks names and numbers
// against the action just taken, and attaches a screenshot of each state.
import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";

let consoleErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  consoleErrors = [];
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
  page.on("pageerror", (e) => consoleErrors.push(e.message));
  await page.goto("/");
  await page.addStyleTag({ content: ".preview-banner { display: none }" });
  await nav(page, "Network");
});

test.afterEach(() => {
  expect(consoleErrors, "no errors in the console").toEqual([]);
});

const nav = (page: Page, name: string) => page.getByRole("navigation").getByRole("button", { name, exact: true }).click();
const route = (page: Page) => page.locator(".route-card");
const vpn = (page: Page) => page.locator(".vpn-card");
const vpnRow = (page: Page, name: string) => vpn(page).locator(".vpn-list li").filter({ hasText: name });

async function shot(page: Page, info: TestInfo, state: string, focus: Locator) {
  await focus.scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  const path = info.outputPath(`${state.replace(/[^a-z0-9]+/gi, "-")}.png`);
  await focus.screenshot({ path });
  await info.attach(state, { path, contentType: "image/png" });
}

async function checkRoute(page: Page, target = "") {
  await page.getByLabel("Server to check the route to").fill(target);
  await route(page).getByRole("button", { name: /^Check (the route|again)$/ }).click();
  await expect(route(page).getByRole("button", { name: "Checking…" })).toHaveCount(0, { timeout: 10_000 });
}

test("route check: where the lag starts, and whether a VPN could help", async ({ page }, info) => {
  await checkRoute(page);
  const r = route(page);
  await expect(r.locator(".route-verdict")).toHaveText("The route is clean: 31 ms to Cloudflare");
  // The route measures the usual trip; the connection check's spikes don't contradict it.
  await expect(r.locator(".route-detail")).toContainText("lag spikes show up in the connection check");
  await expect(r.locator(".route-legend")).toContainText("Your home+4 ms");
  await expect(r.locator(".route-legend")).toContainText("Your provider+10 ms");
  await expect(r.locator(".route-legend")).toContainText("Rest of the way+17 ms");
  await expect(r.locator(".route-legend")).toContainText("In total31 ms");
  await expect(r.locator(".route-vpn .pill")).toHaveText("No VPN needed");
  await r.getByText("Show all 8 hops to Cloudflare (1.1.1.1)").click();
  await expect(r.locator("tbody tr")).toHaveCount(8);
  await expect(r.locator("tbody tr").nth(2)).toContainText("No answer");
  // The slow-to-answer hop is shown as it answered, but doesn't count against the provider.
  await expect(r.locator("tbody tr").nth(4)).toContainText("47 ms");
  await shot(page, info, "route to Cloudflare", r);

  await checkRoute(page, "eu.game.example.net");
  await expect(r.locator(".route-verdict")).toHaveText("Most of the 97 ms is the trip to eu.game.example.net");
  await expect(r.locator(".route-vpn .pill")).toHaveText("A gaming VPN might help");
  await expect(r.locator(".route-vpn")).toContainText("it can't make the server closer");
  await shot(page, info, "route to a far server", r);

  await checkRoute(page, "x; rm -rf");
  await expect(r.locator(".form-error")).toHaveText("Enter a server name (like play.example.com) or an IPv4 address (like 1.1.1.1).");
  await expect(r.locator(".route-result")).toHaveCount(0);
  await shot(page, info, "route with a bad address", r);
});

test("VPN: connect, check through it, compare, and undo", async ({ page }, info) => {
  const v = vpn(page);
  await expect(v.locator(".panel-text")).toHaveText("No VPN is on right now: your traffic goes straight out.");
  await expect(vpnRow(page, "Work VPN").locator(".tag")).toHaveText("Off");
  await expect(vpnRow(page, "Proton VPN")).toContainText("switch it on or off in the app");
  await expect(v.locator(".vpn-compare h3")).toHaveText("The VPN adds 21 ms");
  await expect(v.locator(".vpn-compare")).toContainText("(2.5% against 0%)");
  await shot(page, info, "VPN card, nothing on", v);

  await v.getByRole("button", { name: "Connect Work VPN" }).click();
  await expect(page.locator(".toast")).toContainText('Connected "Work VPN". You can undo it in Changes.');
  await expect(vpnRow(page, "Work VPN").locator(".tag")).toHaveText("Connected");
  await expect(v.locator(".panel-text")).toHaveText("Your traffic goes through Work VPN right now.");
  await expect(v).toContainText("Check your connection again to see what the change did to ping.");
  await shot(page, info, "Work VPN connected", v);

  // The connection check now goes through the VPN.
  await page.getByRole("button", { name: "Check my connection" }).click();
  await expect(page.locator(".summary .machine")).toHaveText(/^VPN\s+·\s+Work VPN$/, { timeout: 10_000 });
  await expect(page.locator(".summary")).toContainText("71 ms");
  // Packet loss reads the same in the header, the finding and the comparison.
  await expect(page.locator(".summary")).toContainText("2.5% lost");
  await expect(page.locator(".finding").filter({ hasText: "2.5% packet loss" })).toHaveCount(1);
  await expect(page.locator(".finding").filter({ hasText: "Your traffic goes through a VPN" })).toContainText("Work VPN carries your connection.");
  await expect(v.locator(".vpn-compare .stat").first()).toContainText("71 ms");
  await expect(v.locator(".vpn-compare .stat").first()).toContainText("Work VPN · just now");
  await shot(page, info, "checked through the VPN", page.locator(".summary"));

  // And so does the route check.
  await checkRoute(page);
  await expect(route(page).locator(".route-verdict")).toHaveText("Through the VPN: 52 ms to Cloudflare");
  await expect(route(page).locator(".route-legend")).toContainText("To the VPN server+24 ms");
  await expect(route(page).locator(".route-vpn .pill")).toHaveText("Compare with it off");
  await shot(page, info, "route through the VPN", route(page));

  // Undo in Changes disconnects it again.
  await nav(page, "Changes");
  const row = page.locator(".change-list li").filter({ hasText: 'Connected the VPN "Work VPN"' });
  await expect(row).toContainText("Undo disconnects it again.");
  await row.getByRole("button", { name: "Undo" }).click();
  await expect(row).toContainText("Undone");
  await nav(page, "Network");
  await page.getByRole("button", { name: "Check again" }).first().click();
  await expect(page.locator(".summary .machine")).toContainText("Wi-Fi", { timeout: 10_000 });
  await expect(vpnRow(page, "Work VPN").locator(".tag")).toHaveText("Off");
  await expect(v.locator(".panel-text")).toHaveText("No VPN is on right now: your traffic goes straight out.");
  await shot(page, info, "after undo", v);
});
