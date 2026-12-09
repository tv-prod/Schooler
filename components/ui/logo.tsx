/** TV logo — same element as TV OS: a CSS mask of /logo-mark.png painted in the text colour (.logo). */
export function Logo({ href, label = "TV Academy", style }: { href?: string; label?: string; style?: React.CSSProperties }) {
  if (href) return <a href={href} className="logo" aria-label={label} style={style} />;
  return <span className="logo" role="img" aria-label={label} style={style} />;
}
