import { useEffect, useState } from "react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { isDesktop, isPortable, openShortcut, retroOpenGames } from "../api";

type Phase =
  | { kind: "none" }
  | { kind: "available"; update: Update; portable: boolean }
  | { kind: "gamesOpen"; update: Update; titles: string[] }
  | { kind: "downloading"; update: Update; percent: number | null }
  | { kind: "error"; message: string };

/**
 * Checks GitHub Releases once on launch. If a newer, correctly signed version
 * exists, offers a one-click update. Offline or "no release yet" is silent.
 */
export function UpdateBanner() {
  const [phase, setPhase] = useState<Phase>({ kind: "none" });

  useEffect(() => {
    if (!isDesktop) return;
    let cancelled = false;
    Promise.all([check(), isPortable().catch(() => false)])
      .then(([update, portable]) => {
        if (!cancelled && update) setPhase({ kind: "available", update, portable });
      })
      .catch((e) => console.warn("Update check failed:", e));
    return () => {
      cancelled = true;
    };
  }, []);

  async function install(update: Update) {
    // The installer closes every Kakusei window, a game's window too.
    const open = await retroOpenGames().catch(() => [] as string[]);
    if (open.length) {
      setPhase({ kind: "gamesOpen", update, titles: open });
      return;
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
      setPhase({ kind: "error", message: String(e) });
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
                  openShortcut("kakuseiDownload").catch((e) => setPhase({ kind: "error", message: String(e) }))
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
          <span>
            Close <strong>{listOf(phase.titles)}</strong> first: updating closes Kakusei and its game window, and
            anything since your last in-game save would be lost.
          </span>
          <span className="update-actions">
            <button className="btn small ghost" onClick={() => setPhase({ kind: "none" })}>
              Later
            </button>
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
