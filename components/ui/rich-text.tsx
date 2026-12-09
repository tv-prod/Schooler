import { Fragment, type ReactNode } from "react";

/**
 * Safe "rich text" renderer for course descriptions and text blocks.
 * Supports: ## / ### headings, "- " and "1. " lists, paragraphs, **bold**, *italic*, [link](https://…).
 * Produces React elements only (never raw HTML), so stored content cannot inject scripts.
 */
export function RichText({ text, className = "prose" }: { text: string | null | undefined; className?: string }) {
  if (!text) return null;
  return <div className={className}>{parseBlocks(text)}</div>;
}

function safeHref(href: string) {
  try {
    const u = new URL(href);
    return ["http:", "https:", "mailto:"].includes(u.protocol) ? u.toString() : null;
  } catch {
    return null;
  }
}

export function parseInline(s: string, keyBase = "i"): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*([^*]+)\*\*)|(\*([^*]+)\*)|(\[([^\]]+)\]\(([^)\s]+)\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    if (m[2]) out.push(<strong key={`${keyBase}-${k++}`}>{m[2]}</strong>);
    else if (m[4]) out.push(<em key={`${keyBase}-${k++}`}>{m[4]}</em>);
    else if (m[6]) {
      const href = safeHref(m[7]);
      out.push(
        href ? (
          <a key={`${keyBase}-${k++}`} href={href} target="_blank" rel="noopener noreferrer nofollow">
            {m[6]}
          </a>
        ) : (
          m[6]
        ),
      );
    }
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

function parseBlocks(text: string): ReactNode[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: ReactNode[] = [];
  let para: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let key = 0;
  const flushPara = () => {
    if (para.length) {
      out.push(
        <p key={key++}>
          {para.map((l, i) => (
            <Fragment key={i}>
              {i > 0 ? <br /> : null}
              {parseInline(l, `p${key}-${i}`)}
            </Fragment>
          ))}
        </p>,
      );
      para = [];
    }
  };
  const flushList = () => {
    if (list) {
      const items = list.items.map((it, i) => <li key={i}>{parseInline(it, `l${key}-${i}`)}</li>);
      out.push(list.ordered ? <ol key={key++}>{items}</ol> : <ul key={key++}>{items}</ul>);
      list = null;
    }
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      flushPara();
      flushList();
      continue;
    }
    const h = /^(#{2,3})\s+(.*)$/.exec(line);
    const ul = /^\s*[-*]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (h) {
      flushPara();
      flushList();
      out.push(h[1].length === 2 ? <h2 key={key++}>{parseInline(h[2])}</h2> : <h3 key={key++}>{parseInline(h[2])}</h3>);
    } else if (ul || ol) {
      flushPara();
      const ordered = !!ol;
      if (list && list.ordered !== ordered) flushList();
      list ??= { ordered, items: [] };
      list.items.push((ul ?? ol)![1]);
    } else {
      flushList();
      para.push(line);
    }
  }
  flushPara();
  flushList();
  return out;
}
