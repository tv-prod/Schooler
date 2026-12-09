import { Button, Section, Text } from "@react-email/components";
import type { EmailBlock } from "@/lib/email/merge";
import { c } from "./layout";

export function EmailBlocks({ blocks }: { blocks: EmailBlock[] }) {
  return (
    <>
      {blocks.map((b, i) => {
        if (b.kind === "button") {
          return (
            <Section key={i} style={{ padding: "8px 0 18px", textAlign: "right" }}>
              <Button
                href={b.url}
                style={{ background: c.accent, color: c.onAccent, fontWeight: 700, fontSize: 15, borderRadius: 9, padding: "12px 22px", textDecoration: "none", display: "inline-block" }}
              >
                {b.label}
              </Button>
            </Section>
          );
        }
        if (b.kind === "credential") {
          return (
            <Text key={i} className="tv-tx2" style={{ color: c.tx2, fontSize: 15, margin: "0 0 8px" }}>
              <strong>{b.label}:</strong>{" "}
              <span
                className="tv-cred"
                dir={b.ltr ? "ltr" : undefined}
                style={{ fontFamily: "ui-monospace, Menlo, Consolas, monospace", background: "#0a0c0f", border: `1px solid ${c.line}`, borderRadius: 6, padding: "2px 8px", unicodeBidi: "isolate" }}
              >
                {b.value}
              </span>
            </Text>
          );
        }
        return (
          <Text key={i} className={i === 0 ? "tv-tx" : "tv-tx2"} style={{ color: i === 0 ? c.tx : c.tx2, fontSize: i === 0 ? 18 : 15, fontWeight: i === 0 ? 600 : 400, lineHeight: 1.6, margin: "0 0 12px" }}>
            {b.text}
          </Text>
        );
      })}
    </>
  );
}
