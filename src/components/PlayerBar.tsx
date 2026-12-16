import { clock, usePlayer } from "../usePlayer";

/** The music player under every page, while there's a song. */
export function PlayerBar(props: { onOpen: () => void }) {
  const p = usePlayer();
  const t = p.track;
  if (!t) return null;
  const dur = p.duration || t.secs || 0;
  return (
    <div className="player-bar" role="region" aria-label="Music player">
      <button className="player-song" onClick={props.onOpen} title="Open Music">
        <span className={`player-disc ${p.playing ? "spin" : ""}`} aria-hidden />
        <span className="player-text">
          <strong>{t.title}</strong>
          <span>{[t.artist, p.from].filter(Boolean).join(" · ")}</span>
        </span>
      </button>

      <div className="player-mid">
        <div className="player-buttons">
          <button className={`icon-btn ${p.shuffle ? "on" : ""}`} onClick={p.toggleShuffle} aria-pressed={p.shuffle} aria-label="Shuffle" title="Shuffle">
            <Glyph d="M4 7h3c4 0 6 10 10 10h3M4 17h3c1.6 0 2.8-1.6 3.9-3.6M14 8.7C15 7.7 16 7 17 7h3M17 4l3 3-3 3M17 14l3 3-3 3" />
          </button>
          <button className="icon-btn" onClick={p.previous} aria-label="Previous song" title="Previous">
            <Glyph d="M6 5v14M19 5 9 12l10 7z" fill />
          </button>
          <button className="icon-btn big" onClick={p.toggle} aria-label={p.playing ? "Pause" : "Play"} title={p.playing ? "Pause" : "Play"}>
            {p.playing ? <Glyph d="M8 5v14M16 5v14" wide /> : <Glyph d="M7 4.5v15L19.5 12z" fill />}
          </button>
          <button className="icon-btn" onClick={p.next} aria-label="Next song" title="Next">
            <Glyph d="M18 5v14M5 5l10 7-10 7z" fill />
          </button>
          <button
            className={`icon-btn ${p.repeat !== "off" ? "on" : ""}`}
            onClick={p.cycleRepeat}
            aria-label={p.repeat === "one" ? "Repeat this song" : p.repeat === "all" ? "Repeat all" : "Repeat off"}
            title={p.repeat === "one" ? "Repeat: this song" : p.repeat === "all" ? "Repeat: all" : "Repeat: off"}
          >
            <Glyph d="M17 3l3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4" />
            {p.repeat === "one" && <span className="repeat-one">1</span>}
          </button>
        </div>
        <div className="player-seek">
          <span>{clock(p.position)}</span>
          <input
            type="range"
            min={0}
            max={Math.max(1, Math.round(dur))}
            value={Math.min(Math.round(p.position), Math.round(dur) || 1)}
            onChange={(e) => p.seek(Number(e.target.value))}
            aria-label="Where in the song"
          />
          <span>{clock(dur)}</span>
        </div>
      </div>

      <div className="player-right">
        <button className="icon-btn" onClick={p.toggleMute} aria-label={p.muted ? "Unmute" : "Mute"} title={p.muted ? "Unmute" : "Mute"}>
          {p.muted || p.volume === 0 ? <Glyph d="M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6" /> : <Glyph d="M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />}
        </button>
        <input
          type="range"
          className="player-volume"
          min={0}
          max={100}
          value={p.muted ? 0 : Math.round(p.volume * 100)}
          onChange={(e) => p.setVolume(Number(e.target.value) / 100)}
          aria-label="Music volume"
        />
        <button className="icon-btn" onClick={p.stop} aria-label="Stop and close the player" title="Stop">
          <Glyph d="M6 6l12 12M18 6 6 18" />
        </button>
      </div>
    </div>
  );
}

function Glyph(props: { d: string; fill?: boolean; wide?: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill={props.fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth={props.wide ? 3 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={props.d} />
    </svg>
  );
}
