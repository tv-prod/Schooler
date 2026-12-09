/**
 * Merge-field rendering for editable email templates (Schooler-style):
 * {{קורס}} {{קישור}} {{מייל}} {{סיסמה}} {{שם}}
 * Pure + unit tested. Output is a list of blocks rendered by React Email (text is escaped by React).
 */
export type MergeVars = {
  course: string;
  link: string;
  email: string;
  /** null for existing users → the password line becomes "הסיסמה שלכם נשארה ללא שינוי" */
  password: string | null;
  name: string;
};

export type EmailBlock =
  | { kind: "text"; text: string; strong?: boolean }
  | { kind: "button"; url: string; label: string }
  | { kind: "credential"; label: string; value: string; ltr: boolean };

export const MERGE_FIELDS = ["{{קורס}}", "{{קישור}}", "{{מייל}}", "{{סיסמה}}", "{{שם}}"] as const;

export function fillSubject(subject: string, vars: Pick<MergeVars, "course" | "name">) {
  const map: Record<string, string> = { "{{קורס}}": vars.course, "{{שם}}": vars.name || "" };
  return subject.replace(/\{\{(?:קורס|שם)\}\}/g, (m) => map[m] ?? m).trim();
}

export function renderTemplate(
  body: string,
  vars: MergeVars,
  labels: { quickLogin: string; passwordUnchanged: string },
): EmailBlock[] {
  const blocks: EmailBlock[] = [];
  const name = vars.name?.trim() || "";
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line === "{{קישור}}") {
      blocks.push({ kind: "button", url: vars.link, label: labels.quickLogin });
      continue;
    }
    if (line.includes("{{סיסמה}}")) {
      if (vars.password === null) {
        blocks.push({ kind: "text", text: labels.passwordUnchanged });
      } else {
        const [label] = line.split("{{סיסמה}}");
        blocks.push({ kind: "credential", label: label.replace(/[:\s]+$/, ""), value: vars.password, ltr: true });
      }
      continue;
    }
    if (/^[^{}]*:\s*\{\{מייל\}\}\s*$/.test(line)) {
      const [label] = line.split("{{מייל}}");
      blocks.push({ kind: "credential", label: label.replace(/[:\s]+$/, ""), value: vars.email, ltr: true });
      continue;
    }
    // Single pass, so a value that itself contains "{{…}}" (e.g. a buyer's name) is never re-substituted.
    const map: Record<string, string> = { "{{שם}}": name, "{{קורס}}": vars.course, "{{מייל}}": vars.email, "{{קישור}}": vars.link };
    const text = line
      .replace(/\{\{(?:שם|קורס|מייל|קישור)\}\}/g, (m) => map[m] ?? m)
      .replace(/^היי\s*,/, "היי,")
      .replace(/\s{2,}/g, " ");
    blocks.push({ kind: "text", text });
  }
  return blocks;
}
