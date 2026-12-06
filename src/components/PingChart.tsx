import { useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { PingStats } from "../types";

/** Fixed hue per series (validated for the dark surface: lightness band, CVD, contrast). */
const SERIES_COLORS = ["#22b088", "#2b8fe6"];

const W = 640;
const H = 168;
const PAD = { top: 12, right: 74, bottom: 22, left: 52 };

function niceMax(v: number): number {
  for (const step of [10, 20, 25, 50, 100, 150, 200, 300, 500, 1000, 2000]) if (v <= step) return step;
  return Math.ceil(v / 1000) * 1000;
}

const ms = (v: number) => `${v < 10 ? v.toFixed(1) : Math.round(v)} ms`;

/**
 * Ping over the few seconds of the check, one line per target. Lost pings are
 * gaps in the line plus a tick on the baseline. Hover or arrow keys show every
 * series at that moment; "Show numbers" has the same values as a table.
 */
export function PingChart({ series }: { series: PingStats[] }) {
  const id = useId();
  const [at, setAt] = useState<number | null>(null);
  const n = Math.max(0, ...series.map((s) => s.samples.length));

  const { yMax, x, y } = useMemo(() => {
    const all = series.flatMap((s) => s.samples.filter((v): v is number => v !== null));
    const yMax = niceMax(Math.max(10, ...all) * 1.1);
    const plotW = W - PAD.left - PAD.right;
    const plotH = H - PAD.top - PAD.bottom;
    return {
      yMax,
      x: (i: number) => PAD.left + (n <= 1 ? 0 : (i / (n - 1)) * plotW),
      y: (v: number) => PAD.top + plotH - (Math.min(v, yMax) / yMax) * plotH,
    };
  }, [series, n]);

  if (n === 0) return null;

  const path = (samples: (number | null)[]) => {
    let d = "";
    let pen = false;
    samples.forEach((v, i) => {
      if (v === null) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };

  const ticks = [0, yMax / 2, yMax];
  const seconds = (i: number) => `${(i / 10).toFixed(1)} s`;

  function onMove(e: PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - PAD.left) / (W - PAD.left - PAD.right)) * (n - 1));
    setAt(Math.max(0, Math.min(n - 1, i)));
  }

  function onKey(e: KeyboardEvent<SVGSVGElement>) {
    if (e.key === "ArrowRight") setAt((a) => Math.min(n - 1, (a ?? -1) + 1));
    else if (e.key === "ArrowLeft") setAt((a) => Math.max(0, (a ?? n) - 1));
    else if (e.key === "Escape") setAt(null);
    else return;
    e.preventDefault();
  }

  const lastPoint = (samples: (number | null)[]) => {
    for (let i = samples.length - 1; i >= 0; i--) {
      const v = samples[i];
      if (v !== null) return { i, v };
    }
    return null;
  };

  // Direct labels at the end of each line, nudged apart if they'd overlap.
  const labels = series
    .map((s, k) => ({ k, s, p: lastPoint(s.samples) }))
    .filter((l) => l.p)
    .map((l) => ({ ...l, ly: y(l.p!.v) }))
    .sort((a, b) => a.ly - b.ly);
  for (let j = 1; j < labels.length; j++) {
    if (labels[j].ly - labels[j - 1].ly < 13) labels[j].ly = labels[j - 1].ly + 13;
  }

  const tipLeft = at !== null && x(at) > W * 0.6;

  return (
    <figure className="ping-chart">
      <div className="chart-legend" aria-hidden>
        {series.map((s, k) => (
          <span key={s.label}>
            <i className="key-line" style={{ background: SERIES_COLORS[k % SERIES_COLORS.length] }} />
            {s.label}
          </span>
        ))}
        {series.some((s) => s.samples.includes(null)) && (
          <span>
            <i className="key-tick" />
            Lost ping
          </span>
        )}
      </div>
      <div className="chart-frame">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Ping over ${seconds(n)}: ${series.map((s) => `${s.label} average ${ms(s.avgMs)}`).join(", ")}`}
          aria-describedby={`${id}-table`}
          tabIndex={0}
          onPointerMove={onMove}
          onPointerLeave={() => setAt(null)}
          onKeyDown={onKey}
          onBlur={() => setAt(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line className="grid-line" x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} />
              <text className="axis-text" x={PAD.left - 6} y={y(t) + 4} textAnchor="end">
                {t === 0 ? "0" : `${Math.round(t)} ms`}
              </text>
            </g>
          ))}
          <text className="axis-text" x={PAD.left} y={H - 4}>
            0 s
          </text>
          <text className="axis-text" x={W - PAD.right} y={H - 4} textAnchor="end">
            {seconds(n - 1)}
          </text>
          {series.map((s, k) => (
            <path key={s.label} className="ping-line" d={path(s.samples)} stroke={SERIES_COLORS[k % SERIES_COLORS.length]} />
          ))}
          {series.map((s, k) =>
            s.samples.map((v, i) =>
              v === null ? (
                <line
                  key={`${k}-${i}`}
                  className="lost-tick"
                  x1={x(i)}
                  x2={x(i)}
                  y1={H - PAD.bottom - 7}
                  y2={H - PAD.bottom + 1}
                />
              ) : null,
            ),
          )}
          {labels.map(({ s, p, ly }) => (
            <text key={s.label} className="series-label" x={x(p!.i) + 6} y={ly + 4}>
              {s.label}
            </text>
          ))}
          {at !== null && (
            <g pointerEvents="none">
              <line className="crosshair" x1={x(at)} x2={x(at)} y1={PAD.top} y2={H - PAD.bottom} />
              {series.map((s, k) => {
                const v = s.samples[at];
                return v == null ? null : (
                  <circle key={s.label} cx={x(at)} cy={y(v)} r={4} fill={SERIES_COLORS[k % SERIES_COLORS.length]} className="dot" />
                );
              })}
            </g>
          )}
        </svg>
        {at !== null && (
          <div
            className="chart-tip"
            style={{
              left: `${(x(at) / W) * 100}%`,
              transform: tipLeft ? "translateX(calc(-100% - 10px))" : "translateX(10px)",
            }}
          >
            <div className="tip-head">{seconds(at)}</div>
            {series.map((s, k) => {
              const v = s.samples[at];
              return (
                <div key={s.label} className="tip-row">
                  <i className="key-line" style={{ background: SERIES_COLORS[k % SERIES_COLORS.length] }} />
                  <strong>{v == null ? "lost" : ms(v)}</strong>
                  <span>{s.label}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <details className="chart-table" id={`${id}-table`}>
        <summary>Show numbers</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Time</th>
              {series.map((s) => (
                <th scope="col" key={s.label}>
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: n }, (_, i) => (
              <tr key={i}>
                <td>{seconds(i)}</td>
                {series.map((s) => {
                  const v = s.samples[i];
                  return <td key={s.label}>{v == null ? "lost" : ms(v)}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
