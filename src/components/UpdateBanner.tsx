import { useEffect, useState } from "react";
import { relaunch } from "@tauri-apps/plugin-process";
import { checkForUpdate, isPortable, openShortcut, retroOpenGames, type AppUpdate } from "../api";
import { errMsg } from "../format";

type Phase =
  | { kind: "none" }
  | { kind: "available"; update: AppUpdate; portable: boolean }
  | { kind: "gamesOpen"; update: AppUpdate; titles: string[]; again: boolean }
  | { kind: "downloading"; update: AppUpdate; percent: number | null }
  | { kind: "error"; message: string };

/** How often a Kakusei left open checks again. */
export const UPDATE_EVERY_MS = 6 * 60 * 60 * 1000;
/** Ask the banner to check now (the sidebar's version chip sends it). */
export const CHECK_EVENT = "kakusei:check-update";
/** The banner's answer to a check asked for: "found", "none" or "failed". */
export const CHECKED_EVENT = "kakusei:update-checked";
export type Checked = "found" | "none" | "failed";

/** Asks for an update check and resolves with its answer. */
export function checkNow(): Promise<Checked> {
  return new Promise((resolve) => {
    const done = (e: Event) => {
      window.removeEventListener(CHECKED_EVENT, done);
      resolve((e as CustomEvent<Checked>).detail);
    };
    window.addEventListener(CHECKED_EVENT, done);
    window.dispatchEvent(new Event(CHECK_EVENT));
  });
}

/**
 * Checks GitHub Releases on launch, every six hours while Kakusei stays open,
 * and whenever asked (the version chip in the sidebar). If a newer, correctly
 * signed version exists, offers a one-click update. Offline or "no release
 * yet" is silent unless the check was asked for.
 */
export function UpdateBanner() {
  const [phase, setPhase] = useState<Phase>({ kind: "none" });

  useEffect(() => {
    let cancelled = false;
    const check = (asked: boolean) =>
      Promise.all([checkForUpdate(), isPortable().catch(() => false)])
        .then(([update, portable]) => {
          if (cancelled) return;
          // Don't interrupt an update already under way.
          if (update) setPhase((p) => (p.kind === "downloading" || p.kind === "gamesOpen" ? p : { kind: "available", update, portable }));
          if (asked) window.dispatchEvent(new CustomEvent<Checked>(CHECKED_EVENT, { detail: update ? "found" : "none" }));
        })
        .catch((e) => {
          console.warn("Update check failed:", e);
          if (asked && !cancelled) window.dispatchEvent(new CustomEvent<Checked>(CHECKED_EVENT, { detail: "failed" }));
        });
    check(false);
    const timer = window.setInterval(() => check(false), UPDATE_EVERY_MS);
    const onAsk = () => check(true);
    window.addEventListener(CHECK_EVENT, onAsk);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener(CHECK_EVENT, onAsk);
    };
  }, []);

  /** Updates, unless a game is open and `anyway` isn't set: the installer closes every Kakusei window, a game's window too. */
  async function install(update: AppUpdate, anyway = false) {
    if (!anyway) {
      const open = await retroOpenGames().catch(() => [] as string[]);
      if (open.length) {
        setPhase({ kind: "gamesOpen", update, titles: open, again: phase.kind === "gamesOpen" });
        return;
      }
    }
    let total = 0;
    let done = 0;
    setPhase({ kind: "downloading", update, percent: null });
    try {
      await update.downloadAndInstall((event) => {
        if (event.event === "Started") {
          total = event.data.contentLength ?? 0;
        } else if (event.event === "Progress") {
          done += event.data.chunkLength;
          setPhase({ kind: "downloading", update, percent: total ? Math.round((done / total) * 100) : null });
        }
      });
      // On Windows the installer closes the app itself; elsewhere, restart.
      await relaunch();
    } catch (e) {
      setPhase({ kind: "error", message: errMsg(e) });
    }
  }

  if (phase.kind === "none") return null;

  return (
    <div className="update-banner" role="status">
      {phase.kind === "available" && (
        <>
          <span>
            <strong>Kakusei {phase.update.version}</strong> is available.
            {phase.portable && " Download the new portable Kakusei.exe and use it instead of this one."}
          </span>
          <span className="update-actions">
            <button className="btn small ghost" onClick={() => setPhase({ kind: "none" })}>
              Later
            </button>
            {phase.portable ? (
              <button
                className="btn small primary"
                onClick={() =>
                  openShortcut("kakuseiDownload").catch((e) => setPhase({ kind: "error", message: errMsg(e) }))
                }
              >
                Download
              </button>
            ) : (
              <button className="btn small primary" onClick={() => install(phase.update)}>
                Update now
              </button>
            )}
          </span>
        </>
      )}
      {phase.kind === "gamesOpen" && (
        <>
          {phase.again ? (
            <span>
              <strong>{listOf(phase.titles)}</strong> {phase.titles.length > 1 ? "are" : "is"} still open. Save in the game and close
              it, or update anyway and lose anything since your last in-game save.
            </span>
          ) : (
            <span>
              Close <strong>{listOf(phase.titles)}</strong> first: updating closes Kakusei and its game window, and anything since
              your last in-game save would be lost.
            </span>
          )}
          <span className="update-actions">
            <button className="btn small ghost" onClick={() => setPhase({ kind: "none" })}>
              Later
            </button>
            {phase.again && (
              <button className="btn small ghost" onClick={() => install(phase.update, true)}>
                Update anyway
              </button>
            )}
            <button className="btn small primary" onClick={() => install(phase.update)}>
              Update now
            </button>
          </span>
        </>
      )}
      {phase.kind === "downloading" && (
        <span>
          Downloading Kakusei {phase.update.version}
          {phase.percent !== null ? `… ${phase.percent}%` : "…"} The app will restart when it's done.
        </span>
      )}
      {phase.kind === "error" && (
        <>
          <span>Update failed: {phase.message}</span>
          <button className="btn small ghost" onClick={() => setPhase({ kind: "none" })}>
            Dismiss
          </button>
        </>
      )}
    </div>
  );
}

/** "A", "A and B", "A, B and C". */
function listOf(titles: string[]): string {
  if (titles.length < 2) return titles.join("");
  return `${titles.slice(0, -1).join(", ")} and ${titles[titles.length - 1]}`;
}

/** The sidebar's version: press it to check for an update now. */
export function VersionChip(props: { version: string }) {
  const [state, setState] = useState<"idle" | "checking" | Checked>("idle");
  useEffect(() => {
    if (state === "idle" || state === "checking") return;
    const t = window.setTimeout(() => setState("idle"), 6000);
    return () => window.clearTimeout(t);
  }, [state]);
  const said = state === "checking" ? "Checking…" : state === "none" ? "Up to date" : state === "failed" ? "Couldn't check" : state === "found" ? "Update found" : null;
  return (
    <button
      className={`version version-check ${state}`}
      title="Check for updates"
      aria-label={`Kakusei ${props.version}. Check for updates`}
      disabled={state === "checking"}
      onClick={() => {
        setState("checking");
        checkNow().then(setState);
      }}
    >
      v{props.version}
      {said && (
        <span className="version-said" role="status">
          {" "}
          · {said}
        </span>
      )}
    </button>
  );
}
