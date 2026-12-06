export function ScoreRing({ score }: { score: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const tone = score >= 90 ? "good" : score >= 70 ? "ok" : score >= 45 ? "warning" : "critical";
  return (
    <div className={`score-ring tone-${tone}`} role="img" aria-label={`Health score ${score} out of 100`}>
      <svg viewBox="0 0 128 128" width="132" height="132">
        <circle cx="64" cy="64" r={r} className="ring-track" />
        <circle
          cx="64"
          cy="64"
          r={r}
          className="ring-value"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - score / 100)}
          transform="rotate(-90 64 64)"
        />
      </svg>
      <div className="score-num">
        <span>{score}</span>
        <small>/100</small>
      </div>
    </div>
  );
}
