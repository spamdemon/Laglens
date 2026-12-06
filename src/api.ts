import { invoke } from "@tauri-apps/api/core";
import type { ScanReport, ShortcutId } from "./types";

/** True inside the desktop app; false in a plain browser (`npm run dev`). */
export const isDesktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function runScan(): Promise<ScanReport> {
  if (isDesktop) {
    return invoke<ScanReport>("run_scan");
  }
  // Browser preview: show the built-in sample PC so the UI can be worked on
  // without Windows. Regenerate with `npm run demo-data`.
  await new Promise((r) => setTimeout(r, 1800));
  const demo = await import("./demo-report.json");
  return demo.default as unknown as ScanReport;
}

export async function openShortcut(id: ShortcutId): Promise<void> {
  if (!isDesktop) {
    throw new Error("Settings shortcuts only work in the desktop app.");
  }
  await invoke("open_shortcut", { id });
}
