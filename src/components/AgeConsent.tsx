/**
 * An unticked box before Kakusei links an account at another company: the
 * person says they're old enough for that company's terms, or a parent or
 * guardian is doing it with them. The save or connect button waits for it.
 */
export type ConsentCompany = "Anthropic" | "Roblox" | "Spotify";

const TEXT: Record<ConsentCompany, { title: string; sub: string }> = {
  Anthropic: {
    title: "This key belongs to an adult (18 or over) who agrees to Anthropic's terms",
    sub: "Anthropic gives API keys to adults only. If you're under 18, ask a parent or guardian to make the key and set this up with you. What you ask is sent to Anthropic under their terms and privacy policy.",
  },
  Roblox: {
    title: "I'm old enough to agree to Roblox's terms, or a parent or guardian agreed to them for me",
    sub: "The key works on your Roblox account and game under Roblox's terms. If you're not sure, ask a parent or guardian first.",
  },
  Spotify: {
    title: "I'm old enough to agree to Spotify's terms, or a parent or guardian agreed to them for me",
    sub: "Kakusei signs in to your Spotify account, which works under Spotify's terms and privacy policy. If you're not sure, ask a parent or guardian first.",
  },
};

export function AgeConsent({ company, checked, onChange }: { company: ConsentCompany; checked: boolean; onChange: (on: boolean) => void }) {
  const t = TEXT[company];
  return (
    <label className="check-row age-consent">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <strong>{t.title}</strong>
        <span className="sub">{t.sub}</span>
      </span>
    </label>
  );
}
