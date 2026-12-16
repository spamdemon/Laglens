/** Kakusei (覚醒, "awakening"): a lightning bolt, the power-up moment. */
export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <defs>
        {/* userSpaceOnUse: the speed lines have zero height, so a per-shape gradient wouldn't render. */}
        <linearGradient id="hy-g" gradientUnits="userSpaceOnUse" x1="8" y1="4" x2="56" y2="60">
          <stop offset="0" style={{ stopColor: "var(--accent, #5ef0c4)" }} />
          <stop offset="1" style={{ stopColor: "var(--accent-2, #38a8ff)" }} />
        </linearGradient>
      </defs>
      <path
        d="M5 23 H17 M2 33 H14 M7 43 H15"
        stroke="url(#hy-g)"
        strokeWidth="4.5"
        strokeLinecap="round"
        opacity="0.7"
      />
      <path d="M41 3 L19 35 H32 L25 61 L53 25 H39 L47 3 Z" fill="url(#hy-g)" stroke="url(#hy-g)" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}
