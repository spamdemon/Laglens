export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <defs>
        <linearGradient id="ll-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5ef0c4" />
          <stop offset="1" stopColor="#38a8ff" />
        </linearGradient>
      </defs>
      <circle cx="27" cy="27" r="19" fill="none" stroke="url(#ll-g)" strokeWidth="6" />
      <path d="M41 41 L56 56" stroke="url(#ll-g)" strokeWidth="8" strokeLinecap="round" />
      <path
        d="M14 28 h6 l3 -8 l5 15 l4 -11 l2 4 h7"
        fill="none"
        stroke="#e8f6ff"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
