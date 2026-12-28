// Kakusei's own line icons for the sidebar: 24×24, drawn with the text colour.
import type { ReactNode } from "react";

const PATHS: Record<string, ReactNode> = {
  ask: (
    <>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4A2.5 2.5 0 0 1 4 13.5z" />
      <path d="M12 6.5l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z" />
    </>
  ),
  scan: (
    <>
      <path d="M4.5 16a8 8 0 1 1 15 0" />
      <path d="M12 16l4-5" />
      <circle cx="12" cy="16" r="1.4" />
      <path d="M7 19.5h10" />
    </>
  ),
  clean: (
    <>
      <path d="M14.5 3.5l-3 7" />
      <path d="M7 11.5h9l1.5 9h-12z" />
      <path d="M9.5 15.5v3M12.5 15.5v3" />
    </>
  ),
  network: (
    <>
      <path d="M3 9a13 13 0 0 1 18 0" />
      <path d="M6 12.5a8.5 8.5 0 0 1 12 0" />
      <path d="M9 16a4 4 0 0 1 6 0" />
      <circle cx="12" cy="19" r="1" />
    </>
  ),
  admin: (
    <>
      <path d="M12 3l7 3v5.5c0 4.5-3 8-7 9.5-4-1.5-7-5-7-9.5V6z" />
      <path d="M9 12l2 2 4-4" />
    </>
  ),
  games: (
    <>
      <path d="M5 6h14M5 12h14M5 18h14" />
      <circle cx="9" cy="6" r="1.8" />
      <circle cx="15" cy="12" r="1.8" />
      <circle cx="8" cy="18" r="1.8" />
    </>
  ),
  playstation: (
    <>
      <path d="M7 8h10a4 4 0 0 1 3.9 4.8l-.8 3.7a2 2 0 0 1-3.4.9L14.5 15h-5l-2.2 2.4a2 2 0 0 1-3.4-.9l-.8-3.7A4 4 0 0 1 7 8z" />
      <path d="M8 10.5v3M6.5 12h3" />
      <circle cx="16" cy="11" r=".6" />
      <circle cx="17.5" cy="13" r=".6" />
    </>
  ),
  retro: (
    <>
      <rect x="6" y="2.5" width="12" height="19" rx="2" />
      <rect x="8.5" y="5" width="7" height="6" rx=".8" />
      <path d="M9 15v3M7.5 16.5h3" />
      <circle cx="15" cy="15.5" r=".8" />
      <circle cx="16" cy="17.8" r=".8" />
    </>
  ),
  roblox: (
    <>
      <path d="M8 7l-5 5 5 5" />
      <path d="M16 7l5 5-5 5" />
      <path d="M13.5 5l-3 14" />
    </>
  ),
  devices: (
    <>
      <rect x="2.5" y="5" width="14" height="10" rx="1.5" />
      <path d="M1.5 18h16" />
      <rect x="17.5" y="9" width="5" height="10" rx="1" />
    </>
  ),
  phone: (
    <>
      <rect x="7" y="2.5" width="10" height="19" rx="2.2" />
      <path d="M11 5h2" />
      <path d="M10.5 18.5h3" />
    </>
  ),
  family: (
    <>
      <circle cx="8.5" cy="7.5" r="2.5" />
      <circle cx="16.5" cy="9" r="2" />
      <path d="M3.5 19a5 5 0 0 1 10 0" />
      <path d="M13.5 19a3.5 3.5 0 0 1 7 0" />
    </>
  ),
  changes: (
    <>
      <path d="M4 12a8 8 0 1 0 2.3-5.6" />
      <path d="M4 4v4h4" />
      <path d="M12 8v4.5l3 2" />
    </>
  ),
  looks: (
    <>
      <path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 2-2 0-1.5-1.5-2-1.5-3.2 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4C21 6.5 17 3 12 3z" />
      <circle cx="7.5" cy="11.5" r="1.2" />
      <circle cx="10" cy="7" r="1.2" />
      <circle cx="15" cy="7.5" r="1.2" />
    </>
  ),
  music: (
    <>
      <path d="M9 18V5l11-2v13" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="17.5" cy="16" r="2.5" />
    </>
  ),
  journal: (
    <>
      <path d="M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6z" />
      <path d="M9 3v18" />
      <path d="M13 8h3" />
      <path d="M13 12h3" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
      <path d="M3.5 9.5h17" />
      <path d="M8 3v4" />
      <path d="M16 3v4" />
      <path d="M8 13.5h2" />
      <path d="M14 13.5h2" />
      <path d="M8 17h2" />
    </>
  ),
  books: (
    <>
      <path d="M4 19V5a2 2 0 0 1 2-2h12v15H6a2 2 0 0 0-2 2z" />
      <path d="M4 19a2 2 0 0 0 2 2h12v-3" />
      <path d="M14.5 6.5l2 2L11 14H9v-2z" />
    </>
  ),
  dojo: (
    <>
      <path d="M3 5c3 1 15 1 18 0" />
      <path d="M5 9h14" />
      <path d="M7 5.8V21" />
      <path d="M17 5.8V21" />
      <path d="M12 6v3" />
    </>
  ),
  chess: (
    <>
      <path d="M7 21h10" />
      <path d="M8.5 21v-2.5h7V21" />
      <path d="M9.5 18.5c0-2.6.7-4.3 2.6-5.8l-2.9-.9-1.6 1.3-1.4-1.6 3.4-4.6.5-2.6 2.1 1.6c3.4 1 5.2 4.3 4.6 9.2l-.4 3.2" />
      <circle cx="12.4" cy="7.9" r=".7" />
    </>
  ),
  clicker: (
    <>
      <path d="M9 4.5l10 5.2-4.4 1.3 3.1 4.7-2.2 1.4-3.1-4.7-3.3 3.1z" />
      <path d="M4.5 4.5l1.6 1.6" />
      <path d="M3.5 9.5h2.2" />
      <path d="M9.5 3.5v-1" />
      <path d="M4 15.5l1.8-1.4" />
    </>
  ),
  life: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3a4.5 4.5 0 0 1 0 9a4.5 4.5 0 0 0 0 9" />
      <circle cx="12" cy="7.5" r="1.2" />
      <circle cx="12" cy="16.5" r="1.2" />
    </>
  ),
};

export type IconName = keyof typeof PATHS;

export function Icon(props: { name: string; size?: number }) {
  const s = props.size ?? 18;
  return (
    <svg
      className="icon"
      width={s}
      height={s}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {PATHS[props.name]}
    </svg>
  );
}
