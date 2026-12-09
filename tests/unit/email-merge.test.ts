import { describe, expect, it } from "vitest";
import { fillSubject, renderTemplate } from "@/lib/email/merge";
import { he } from "@/lib/i18n/he";

const labels = { quickLogin: "כניסה מהירה", passwordUnchanged: "הסיסמה נשארה ללא שינוי" };
const vars = { course: "עריכת וידאו", link: "https://x.test/auth/magic?token=t", email: "dana@example.com", password: "Kp7m-x4Qe-9vRt-h3Wa", name: "דנה" };

describe("email merge fields", () => {
  it("fills the subject", () => {
    expect(fillSubject("פרטי הגישה לקורס {{קורס}} · {{שם}}", vars)).toBe("פרטי הגישה לקורס עריכת וידאו · דנה");
  });

  it("renders the default template into text, button and credential blocks", () => {
    const b = renderTemplate(he.email.accessBody, vars, labels);
    expect(b[0]).toEqual({ kind: "text", text: "היי דנה, ברוכים הבאים לקורס עריכת וידאו!" });
    expect(b).toContainEqual({ kind: "button", url: vars.link, label: "כניסה מהירה" });
    expect(b).toContainEqual({ kind: "credential", label: "שם משתמש", value: vars.email, ltr: true });
    expect(b).toContainEqual({ kind: "credential", label: "סיסמה זמנית", value: vars.password, ltr: true });
  });

  it("existing users get the 'password unchanged' line instead of a password", () => {
    const b = renderTemplate(he.email.accessBody, { ...vars, password: null }, labels);
    expect(b.some((x) => x.kind === "credential" && x.value === vars.password)).toBe(false);
    expect(b).toContainEqual({ kind: "text", text: labels.passwordUnchanged });
  });

  it("missing name doesn't leave a dangling space or comma", () => {
    const b = renderTemplate("היי {{שם}}, שלום", { ...vars, name: "" }, labels);
    expect(b[0]).toEqual({ kind: "text", text: "היי, שלום" });
  });

  it("does not interpret merge values as fields (no double substitution)", () => {
    const b = renderTemplate("שלום {{שם}}", { ...vars, name: "{{מייל}}" }, labels);
    expect(b[0]).toEqual({ kind: "text", text: "שלום {{מייל}}" });
  });
});
