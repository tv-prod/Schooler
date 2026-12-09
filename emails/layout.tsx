import { Body, Container, Head, Html, Preview, Section, Text } from "@react-email/components";
import type { ReactNode } from "react";

/** TV OS dark colors with a light fallback for clients that force light mode. */
export const c = {
  bg: "#0c0e11",
  raise: "#14171c",
  line: "#2e343d",
  tx: "#eceff3",
  tx2: "#c5ccd6",
  mut: "#98a2af",
  accent: "#38c6f4",
  onAccent: "#06080a",
};

const css = `
  :root { color-scheme: light dark; supported-color-schemes: light dark; }
  @media (prefers-color-scheme: light) {
    .tv-body { background:#f3f4f7 !important; }
    .tv-card { background:#ffffff !important; border-color:#e6e8ec !important; }
    .tv-tx { color:#0b1220 !important; }
    .tv-tx2 { color:#283241 !important; }
    .tv-mut { color:#556070 !important; }
    .tv-cred { background:#f4f5f8 !important; border-color:#d3d8df !important; }
  }
`;

export function EmailLayout({ preview, children, footer }: { preview: string; children: ReactNode; footer: string }) {
  return (
    <Html lang="he" dir="rtl">
      <Head>
        <meta name="color-scheme" content="light dark" />
        <meta name="supported-color-schemes" content="light dark" />
        <style>{css}</style>
      </Head>
      <Preview>{preview}</Preview>
      <Body className="tv-body" style={{ background: c.bg, margin: 0, padding: "32px 12px", fontFamily: "Heebo, Arial, Helvetica, sans-serif", direction: "rtl" }}>
        <Container style={{ maxWidth: 520, margin: "0 auto" }}>
          <Section style={{ paddingBottom: 18, textAlign: "right" }}>
            <table role="presentation" cellPadding={0} cellSpacing={0} style={{ display: "inline-table" }}>
              <tbody>
                <tr>
                  <td style={{ background: c.accent, color: c.onAccent, fontWeight: 700, fontSize: 14, borderRadius: 7, padding: "5px 9px", fontFamily: "Rubik, Arial, sans-serif" }}>TV</td>
                  <td className="tv-tx" style={{ color: c.tx, fontWeight: 600, fontSize: 15, paddingRight: 10, fontFamily: "Rubik, Arial, sans-serif" }}>TV Academy</td>
                </tr>
              </tbody>
            </table>
          </Section>
          <Section className="tv-card" style={{ background: c.raise, border: `1px solid ${c.line}`, borderRadius: 14, padding: "28px 26px", textAlign: "right" }}>
            {children}
          </Section>
          <Text className="tv-mut" style={{ color: c.mut, fontSize: 12.5, textAlign: "center", marginTop: 18 }}>{footer}</Text>
        </Container>
      </Body>
    </Html>
  );
}
