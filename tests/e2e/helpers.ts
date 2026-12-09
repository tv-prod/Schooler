import fs from "node:fs";
import path from "node:path";
import { expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";

if (!process.env.SEED_PASSWORD) throw new Error("E2E needs SEED_PASSWORD (the password the seed gave the demo users) in .env.local");
export const SEED_PASSWORD = process.env.SEED_PASSWORD;
export const ADMIN_EMAIL = (process.env.ADMIN_EMAILS || "admin@example.com").split(",")[0].trim();
export const WEBHOOK_SECRET = process.env.PURCHASE_WEBHOOK_SECRET || "";
const OUTBOX = path.join(process.cwd(), ".outbox");

export type OutboxMail = { to: string; subject: string; template: string; html: string; text: string };

/** Emails "sent" in file mode (.outbox/*.json). */
export function outbox(to: string): OutboxMail[] {
  if (!fs.existsSync(OUTBOX)) return [];
  return fs
    .readdirSync(OUTBOX)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(fs.readFileSync(path.join(OUTBOX, f), "utf8")) as OutboxMail)
    .filter((m) => m.to === to);
}

export function uniq(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export async function purchase(api: APIRequestContext, data: Record<string, unknown>) {
  return api.post("/api/webhooks/purchase", { headers: { "X-Webhook-Secret": WEBHOOK_SECRET }, data });
}

export async function passwordLogin(page: Page, email: string, password = SEED_PASSWORD) {
  await page.goto("/login");
  await page.getByRole("button", { name: "מייל וסיסמה" }).click();
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.getByRole("button", { name: "כניסה", exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

export async function newLoggedIn(browser: Browser, email: string, password?: string, userAgent?: string) {
  const ctx = await browser.newContext({ userAgent });
  const page = await ctx.newPage();
  await passwordLogin(page, email, password);
  return page;
}

export function tempPasswordFrom(mail: OutboxMail) {
  const m = mail.text.match(/סיסמה זמנית:\s*(\S+)/);
  expect(m, "access email contains a temp password").toBeTruthy();
  return m![1];
}

export function magicLinkFrom(mail: OutboxMail) {
  const m = mail.text.match(/(https?:\/\/\S+\/auth\/magic\?\S+)/);
  expect(m, "access email contains a magic link").toBeTruthy();
  // The link carries the app URL; point it at the server under test.
  const u = new URL(m![1]);
  return u.pathname + u.search;
}
