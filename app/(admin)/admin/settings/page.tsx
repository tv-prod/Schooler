import { desc, eq, ilike, or, type SQL } from "drizzle-orm";
import Link from "next/link";
import { db } from "@/db";
import { auditLog, users } from "@/db/schema";
import { EmailTemplateForm } from "@/components/admin/email-template-form";
import { SettingsForm } from "@/components/admin/settings-form";
import { getAccessTemplate } from "@/lib/email/send";
import { env, isPlaceholder } from "@/lib/env";
import { fmtDateTime } from "@/lib/format";
import { he } from "@/lib/i18n/he";
import { requireAdmin } from "@/lib/session";
import { getAllSettings } from "@/lib/settings";

export const metadata = { title: he.admin.settings.title };
const t = he.admin.settings;
const TABS = [
  { key: "general", label: t.defaults },
  { key: "email", label: t.emailTemplate },
  { key: "integrations", label: t.integrations },
  { key: "audit", label: he.admin.audit },
] as const;
type Tab = (typeof TABS)[number]["key"];

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; page?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const tab: Tab = (TABS.find((x) => x.key === sp.tab)?.key ?? "general") as Tab;
  return (
    <>
      <div className="head">
        <div>
          <h1 className="h1">{t.title}</h1>
          <div className="sub">מגבלות ברירת מחדל, מייל הגישה, חיבורים ויומן פעולות.</div>
        </div>
      </div>
      <nav className="tabs" aria-label={t.title} style={{ marginBottom: 16 }}>
        {TABS.map((x) => (
          <Link key={x.key} href={`/admin/settings?tab=${x.key}`} aria-current={tab === x.key ? "page" : undefined}>
            {x.label}
          </Link>
        ))}
      </nav>
      {tab === "general" ? <SettingsForm initial={await getAllSettings()} /> : null}
      {tab === "email" ? <GlobalTemplate /> : null}
      {tab === "integrations" ? <Integrations /> : null}
      {tab === "audit" ? <Audit q={sp.q} page={Number(sp.page) || 1} /> : null}
    </>
  );
}

async function GlobalTemplate() {
  const tpl = await getAccessTemplate(null);
  return (
    <>
      <p className="mut" style={{ marginTop: 0 }}>התבנית הזו משמשת כל קורס שאין לו תבנית ייעודית.</p>
      <EmailTemplateForm courseId={null} initial={{ subject: tpl.subject, body: tpl.body }} source={tpl.source} />
    </>
  );
}

function status(ok: boolean, okText = "מוגדר", missing = "חסר / placeholder") {
  return <span className={ok ? "tag ok" : "tag warn"} data-testid="integration-status">{ok ? okText : missing}</span>;
}

/** Only reports whether each secret is configured. Values never leave the server. */
function Integrations() {
  const b = env.bunny();
  const transport = env.emailTransport();
  const rows: { name: string; vars: string; node: React.ReactNode; note?: string }[] = [
    { name: "Bunny Stream · API", vars: "BUNNY_STREAM_LIBRARY_ID, BUNNY_STREAM_API_KEY", node: status(!isPlaceholder(b.libraryId) && !isPlaceholder(b.apiKey)), note: "העלאת וידאו וייבוא אוספים" },
    { name: "Bunny Stream · Token auth", vars: "BUNNY_STREAM_TOKEN_AUTH_KEY", node: status(!isPlaceholder(b.tokenKey)), note: "חתימת קישורי הטמעה (נוצרת בשרת בלבד)" },
    { name: "Bunny Stream · Webhook", vars: "BUNNY_WEBHOOK_SECRET", node: status(!isPlaceholder(b.webhookSecret)), note: `${env.appUrl()}/api/webhooks/bunny?secret=…` },
    {
      name: "מיילים",
      vars: "EMAIL_TRANSPORT, RESEND_API_KEY, EMAIL_FROM",
      node:
        transport === "file" ? (
          <span className="tag wait" data-testid="integration-status">קובץ מקומי (.outbox) · לא נשלח</span>
        ) : (
          status(!isPlaceholder(process.env.RESEND_API_KEY || ""), "Resend")
        ),
      note: env.emailFrom(),
    },
    { name: "Vercel Blob", vars: "BLOB_READ_WRITE_TOKEN", node: status(!isPlaceholder(env.blobToken()), "Blob", "אחסון מקומי (פיתוח)"), note: "קבצים מצורפים, PDF ותמונות" },
    { name: "Webhook רכישה · סוד", vars: "PURCHASE_WEBHOOK_SECRET", node: status(!isPlaceholder(env.webhookSecret())) },
    { name: "Webhook רכישה · HMAC", vars: "PURCHASE_WEBHOOK_HMAC_SECRET", node: status(!isPlaceholder(env.webhookHmacSecret()), "מוגדר", "לא בשימוש (אופציונלי)") },
    { name: "Grow · Webhook תשלום", vars: "GROW_WEBHOOK_TOKEN, GROW_WEBHOOK_KEY", node: status(!isPlaceholder(env.growWebhookToken())), note: `${env.appUrl()}/api/webhooks/grow?token=…` },
    {
      name: "Morning · חשבונית מס קבלה",
      vars: "MORNING_API_KEY_ID, MORNING_API_KEY_SECRET, MORNING_INVOICE_ENABLED",
      node: status(env.morning().enabled && !!env.morning().keyId && !!env.morning().keySecret, "פעיל", "כבוי"),
      note: "הפקה אוטומטית אחרי תשלום ב-Grow",
    },
    { name: "מסד נתונים", vars: "DATABASE_URL", node: status(!!process.env.DATABASE_URL) },
  ];
  return (
    <section className="card">
      <div className="card-h">
        <h2 className="h2" style={{ fontSize: 16 }}>{t.integrations}</h2>
        <span className="mut small">ערכים סודיים לעולם לא מוצגים כאן — רק סטטוס.</span>
      </div>
      <div className="tscroll">
        <table className="t">
          <thead>
            <tr><th>חיבור</th><th>{t.envVars}</th><th>{he.admin.students.status}</th><th className="hide-sm">הערה</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name}>
                <td>{r.name}</td>
                <td className="ltr mut small" style={{ fontFamily: "ui-monospace, monospace" }}>{r.vars}</td>
                <td>{r.node}</td>
                <td className="mut small hide-sm ltr">{r.note ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const PAGE = 50;
async function Audit({ q, page }: { q?: string; page: number }) {
  const term = q?.trim().slice(0, 100);
  let where: SQL | undefined;
  if (term) {
    const like = `%${term.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
    where = or(ilike(auditLog.action, like), ilike(auditLog.targetId, like), ilike(users.email, like));
  }
  const rows = await db
    .select({ id: auditLog.id, action: auditLog.action, targetType: auditLog.targetType, targetId: auditLog.targetId, meta: auditLog.meta, createdAt: auditLog.createdAt, actor: users.email })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.actorUserId))
    .where(where)
    .orderBy(desc(auditLog.createdAt))
    .limit(PAGE + 1)
    .offset((Math.max(1, page) - 1) * PAGE);
  const more = rows.length > PAGE;
  const qs = (p: number) => `/admin/settings?tab=audit${term ? `&q=${encodeURIComponent(term)}` : ""}&page=${p}`;
  return (
    <section className="card">
      <div className="card-h">
        <h2 className="h2" style={{ fontSize: 16 }}>{he.admin.audit}</h2>
        <form role="search" action="/admin/settings" className="hstack" style={{ gap: 8 }}>
          <input type="hidden" name="tab" value="audit" />
          <label htmlFor="aq" className="sr">חיפוש ביומן</label>
          <input id="aq" name="q" className="fld boxed" defaultValue={term} placeholder="פעולה, מזהה או מייל" />
          <button className="btn sm">{he.common.search}</button>
        </form>
      </div>
      <div className="tscroll">
        <table className="t">
          <thead>
            <tr><th>זמן</th><th>מבצע</th><th>פעולה</th><th>יעד</th><th className="hide-sm">פרטים</th></tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={5} className="mut">אין רשומות</td></tr>
            ) : (
              rows.slice(0, PAGE).map((r) => (
                <tr key={r.id} data-testid="audit-row">
                  <td className="num mut">{fmtDateTime(r.createdAt)}</td>
                  <td className="ltr small">{r.actor ?? "מערכת"}</td>
                  <td className="ltr"><span className="tag">{r.action}</span></td>
                  <td className="ltr small mut ell" style={{ maxWidth: 220 }}>{r.targetType ? `${r.targetType}:${r.targetId ?? ""}` : "—"}</td>
                  <td className="ltr small mut2 ell hide-sm" style={{ maxWidth: 320 }}>{r.meta ? JSON.stringify(r.meta).slice(0, 200) : ""}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {page > 1 || more ? (
        <div className="hstack between" style={{ padding: "12px 20px" }}>
          {page > 1 ? <Link className="btn sm ghost" href={qs(page - 1)}>הקודם</Link> : <span />}
          {more ? <Link className="btn sm ghost" href={qs(page + 1)}>הבא</Link> : null}
        </div>
      ) : null}
    </section>
  );
}
