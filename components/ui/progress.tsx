/** TV OS .bar (thick variant from academy.css) with progressbar semantics. */
export function ProgressBar({ percent, label }: { percent: number; label?: string }) {
  const p = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div className={"bar thick" + (p >= 100 ? " done" : "")} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p} aria-label={label}>
      <span style={{ width: `${p}%` }} />
    </div>
  );
}

export function ProgressRing({ percent, label }: { percent: number; label?: string }) {
  const p = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div className={"ring" + (p >= 100 ? " done" : "")} style={{ ["--p" as string]: p }} role="img" aria-label={label ? `${label}: ${p}%` : `${p}%`}>
      <span>{p}%</span>
    </div>
  );
}
