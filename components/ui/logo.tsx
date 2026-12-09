/**
 * TV logo mark (46×28). Placeholder until Gal provides the TV OS /logo-mark.png —
 * drop the file in /public and swap the <svg> for <img src="/logo-mark.png">.
 */
export function LogoMark({ className = "logo-mark" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 46 28" fill="none" aria-hidden="true">
      <rect x="0.5" y="0.5" width="45" height="27" rx="7" fill="var(--accent)" />
      <path d="M9 9h11M14.5 9v11M24 9l4.5 11L33 9" stroke="var(--on-accent)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="38.5" cy="9.5" r="1.8" fill="var(--on-accent)" />
    </svg>
  );
}
