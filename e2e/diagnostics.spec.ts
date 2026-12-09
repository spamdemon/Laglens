// v0.7 diagnostics against the browser preview's sample PC: "Copy report for
// Claude", and "Send to the developer", whose report the weekly summary
// (scripts/weekly-diagnostics.mjs) must be able to read back.
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { scrub } from "../src/diagnostics";
// @ts-expect-error: plain JavaScript, run by Node in the weekly workflow
import { parseIssue, summarize } from "../scripts/weekly-diagnostics.mjs";

let consoleErrors: string[] = [];

test.beforeEach(async ({ page, context }) => {
  consoleErrors = [];
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
  page.on("pageerror", (e) => consoleErrors.push(e.message));
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.addStyleTag({ content: ".preview-banner { display: none }" });
});

test.afterEach(() => {
  expect(consoleErrors, "no errors in the console").toEqual([]);
});

const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());
const toast = (page: Page) => page.locator(".toast");

async function shot(page: Page, info: TestInfo, state: string) {
  await page.waitForTimeout(250);
  const path = info.outputPath(`${state.replace(/[^a-z0-9]+/gi, "-")}.png`);
  await page.screenshot({ path });
  await info.attach(state, { path, contentType: "image/png" });
}

async function scanned(page: Page) {
  await page.getByRole("button", { name: "Scan my PC" }).click();
  await expect(page.locator(".summary h1")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(".refreshing")).toHaveCount(0, { timeout: 10_000 });
  return Number(await page.locator(".summary .score-num > span").textContent());
}

test("scrub leaves out names, e-mail and addresses, but not version numbers", () => {
  expect(
    scrub("C:\\Users\\Ryan Smith\\AppData\\x.dll and /home/ryan/.config failed for ryan.s@example.com via 192.168.1.20"),
  ).toBe("C:\\Users\\<you>\\AppData\\x.dll and /home/<you>/.config failed for <e-mail> via <address>");
  // A name at the end of the path, and two paths on one line.
  expect(scrub("Couldn't read C:\\Users\\Ryan and D:\\Users\\sam\\x")).toBe("Couldn't read C:\\Users\\<you> and D:\\Users\\<you>\\x");
  // Driver and Windows versions stay readable.
  expect(scrub("Driver 31.0.15.3623, Windows 10.0.26100")).toBe("Driver 31.0.15.3623, Windows 10.0.26100");
});

test("copy report for Claude", async ({ page }, info) => {
  const score = await scanned(page);
  await page.getByRole("button", { name: "Copy report for Claude" }).click();
  await expect(toast(page)).toContainText("Report copied. Paste it into Claude");
  const text = await clipboard(page);

  expect(text.startsWith("# Kakusei report\n")).toBe(true);
  expect(text).toContain("> For Claude: this is a read-only report from Kakusei");
  expect(text).toContain(`- Score: ${score}/100`);
  // Every finding the page shows is in it, with its id.
  expect(text).toContain("### Fix now: Monitor is running at 60 Hz but supports 165 Hz (`display.refresh-rate`)");
  expect(text).toContain("### Warning: NVIDIA GeForce RTX 3060 driver is 15 months old (`gpu.driver-age`)");
  expect(text).toContain("Driver 31.0.15.3623 from 2025-08-14");
  expect(text).toContain("## Busiest apps");
  expect(text).not.toContain("alex");
  expect(text).not.toContain("kakusei-diagnostics");
  await shot(page, info, "copied for Claude");
});

test("send to the developer: preview, copy, and the weekly summary reads it back", async ({ page }, info) => {
  const opened: string[] = [];
  await page.route("https://github.com/**", (r) => {
    opened.push(r.request().url());
    return r.abort();
  });
  page.on("popup", (p) => opened.push(p.url()));
  const score = await scanned(page);

  await page.getByRole("button", { name: "Send to the developer" }).click();
  const dialog = page.getByRole("dialog", { name: "Send a report to the developer" });
  await expect(dialog.getByText("The issue is public:")).toBeVisible();
  const preview = dialog.getByLabel("Report to send");
  await expect(preview).toContainText("```json kakusei-diagnostics");
  const shown = await preview.textContent();
  await shot(page, info, "send preview");

  await dialog.getByRole("button", { name: "Copy and open GitHub" }).click();
  await expect(dialog.getByText("In the browser preview GitHub doesn't open")).toBeVisible();
  await shot(page, info, "send copied");
  const text = await clipboard(page);
  expect(text).toBe(shown);
  // The preview never opens GitHub: its report is sample data.
  expect(opened).toEqual([]);

  // What GitHub would save for an issue made with the form, read the way the weekly workflow reads it.
  const body = `### Report\n\n${text}\n\n### What happened? (optional)\n\nRoblox stutters`;
  const r = parseIssue({ number: 42, user: { id: 1 }, created_at: "2026-12-08T10:00:00Z", body });
  expect(r.data.score).toBe(score);
  expect(r.data.app).toMatch(/^\d+\.\d+\.\d+$/);
  expect(r.data.findings.length).toBe(19);
  expect(r.titles.get("gpu.driver-age")).toBe("NVIDIA GeForce RTX 3060 driver is 15 months old");
  expect(r.comment).toBe("Roblox stutters");
  const summary = summarize([r], new Date("2026-12-01"), new Date("2026-12-08"));
  expect(summary).toContain(`Average ${score}, median ${score}`);
  // Two apps are heavy, but that's one report with the problem.
  expect(summary).toContain("| Microsoft Defender is using 18% of your CPU (`process.heavy`) | 1 | 100% | Warning | yes |");
  expect(summary).toContain("| NVIDIA GeForce RTX 3060 driver is 15 months old (`gpu.driver-age`) | 1 | 100% |");

  await dialog.getByRole("button", { name: "Copy again" }).click();
  await expect(toast(page)).toHaveText("Report copied again.");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toHaveCount(0);
});
