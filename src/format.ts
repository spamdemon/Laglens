const GIB = 1024 ** 3;
const MIB = 1024 ** 2;

export function bytes(b: number): string {
  if (b >= GIB) return `${(b / GIB).toFixed(1)} GB`;
  return `${Math.round(b / MIB)} MB`;
}

/** Sizes from a few bytes up: "512 bytes", "40 KB", "3.1 MB", "1.2 GB". */
export function size(b: number): string {
  if (b >= GIB) return `${(b / GIB).toFixed(1)} GB`;
  if (b >= MIB) return `${(b / MIB).toFixed(b >= 10 * MIB ? 0 : 1)} MB`;
  if (b >= 1024) return `${Math.round(b / 1024)} KB`;
  return `${b} ${b === 1 ? "byte" : "bytes"}`;
}

export function duration(secs: number): string {
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function pct(n: number): string {
  return `${n < 10 ? n.toFixed(1) : Math.round(n)}%`;
}

/** Decimal gigabytes, the way Apple labels iPhone storage (128 GB). */
export function gb(b: number): string {
  if (b >= 1e9) return `${(b / 1e9).toFixed(b >= 1e11 ? 0 : 1)} GB`;
  return `${Math.round(b / 1e6)} MB`;
}

export function errMsg(e: unknown): string {
  return (e instanceof Error ? e.message : String(e)).replace(/^Error: /, "");
}

/** "just now", "5 min ago", "3 h ago", else the date. */
export function ago(unix: number): string {
  const s = Math.floor(Date.now() / 1000) - unix;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return new Date(unix * 1000).toLocaleDateString();
}

/** "Friday" for a day in the coming week, else the date. */
export function untilDay(unix: number): string {
  const d = new Date(unix * 1000);
  const days = (unix * 1000 - Date.now()) / 86400000;
  return days < 6.5 ? d.toLocaleDateString(undefined, { weekday: "long" }) : d.toLocaleDateString();
}

/** Packet loss as the Rust side words it: "2.5%", "3%". */
export function lossPct(v: number): string {
  return Math.abs(v - Math.round(v)) < 0.05 ? `${Math.round(v)}%` : `${v.toFixed(1)}%`;
}
