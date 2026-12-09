// v0.7 PlayStation page against the browser preview's sample data: a
// DualSense over Bluetooth whose left stick drifts, and a PC that isn't quite
// ready for PS Remote Play (2.4 GHz Wi-Fi, an unsteady connection).
import { expect, test, type Page, type TestInfo } from "@playwright/test";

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

async function shot(page: Page, info: TestInfo, state: string) {
  await page.waitForTimeout(250);
  const path = info.outputPath(`${state.replace(/[^a-z0-9]+/gi, "-")}.png`);
  await page.screenshot({ path, fullPage: true });
  await info.attach(state, { path, contentType: "image/png" });
}

test("controller battery, stick test and Remote Play readiness", async ({ page }, info) => {
  await page.getByRole("navigation").getByRole("button", { name: "PlayStation", exact: true }).click();
  const pad = page.getByLabel("DualSense 1");
  await expect(pad).toContainText("Bluetooth");
  await expect(pad).toContainText("Battery 65%");
  await expect(pad).not.toContainText("charging");

  const remote = page.locator("section", { has: page.getByRole("heading", { name: "PS Remote Play" }) });
  await expect(remote.locator(".ps-verdict")).toHaveText("2 things to sort out for PS Remote Play");
  const check = (title: string) => remote.locator(".check-list li").filter({ hasText: title });
  await expect(check("PS Remote Play 8.5.0 is installed").locator(".pill")).toHaveText("OK");
  await expect(check("On 2.4 GHz Wi-Fi").locator(".pill")).toHaveText("Fix");
  await expect(check("Your connection isn't steady").locator(".pill")).toHaveText("Fix");
  await expect(check("Sony only lists Intel processors").locator(".pill")).toHaveText("Check");
  // The same controller the card above shows.
  await expect(check("DualSense connected over Bluetooth").locator(".pill")).toHaveText("OK");
  await expect(remote.locator(".check-list li .pill", { hasText: "Fix" })).toHaveCount(2);
  await shot(page, info, "loaded");

  await pad.getByRole("button", { name: "Test the sticks" }).click();
  await expect(pad.getByText("Put the controller down and don't touch it")).toBeVisible();
  await expect(pad.getByRole("button", { name: "Listening…" })).toBeDisabled();
  await expect(pad.locator(".pad-test.done strong")).toHaveText("The left stick is drifting", { timeout: 5_000 });
  const row = (name: string) => pad.locator(".stick-table tr").filter({ has: page.getByRole("rowheader", { name }) });
  await expect(row("Left stick").locator(".pill")).toHaveText("Drifting");
  await expect(row("Left stick")).toContainText("16.4% off centre");
  await expect(row("Left stick")).toContainText("Rests 16% to the right of the centre");
  await expect(row("Right stick").locator(".pill")).toHaveText("Centred");
  await expect(row("Triggers")).toContainText("L2 0%, R2 1% at rest");
  await shot(page, info, "stick test");

  // The preview opens nothing.
  await remote.getByRole("button", { name: "Open PS Remote Play" }).click();
  await expect(page.locator(".toast")).toHaveText("In the browser preview nothing opens. The desktop app opens PS Remote Play.");

  // Checking again keeps the result of the controller that's still there.
  await page.getByRole("button", { name: "Check again" }).click();
  await expect(page.getByRole("button", { name: "Check again" })).toBeEnabled();
  await expect(pad.locator(".pad-test.done strong")).toHaveText("The left stick is drifting");
});
