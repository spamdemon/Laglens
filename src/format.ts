const GIB = 1024 ** 3;
const MIB = 1024 ** 2;

export function bytes(b: number): string {
  if (b >= GIB) return `${(b / GIB).toFixed(1)} GB`;
  return `${Math.round(b / MIB)} MB`;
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
