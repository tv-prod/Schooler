import { asc, count, desc, eq, type SQL } from "drizzle-orm";
import Link from "next/link";
import { db } from "@/db";
import { courses, productMappings, webhookEvents } from "@/db/schema";
import { CopyField, DeleteMappingButton, MappingForm, RetryButton } from "@/components/admin/purchases";
import { WebhookStatusTag } from "@/components/admin/status-tags";
import { Icon } from "@/components/ui/icon";
import { env } from "@/lib/env";
import { fmtDateTime } from "@/lib/format";
import { he } from "@/lib/i18n/he";
import { requireAdmin } from "@/lib/session";

export const metadata = { title: he.admin.purchases.title };

const TABS = [
  { key: "log", label: he.admin.purchases.log },
  { key: "mappings", label: he.admin.purchases.mappings },
  { key: "setup", label: he.admin.purchases.setup },
] as const;
const STATUSES = ["failed", "processed", "duplicate", "ignored", "received"] as const;
const PAGE = 50;

export default async function PurchasesPage({ searchParams }: { searchParams: Promise<{ tab?: string; status?: string; page?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const tab = TABS.some((t) => t.key === sp.tab) ? sp.tab! : "log";

  return (
    <>
      <div className="head" style={{ marginBottom: 14 }}>
        <div>
          <h1 className="h1">{he.admin.purchases.title}</h1>
          <div className="sub">Zapier · Green Invoice (Morning) → {he.admin.purchases.webhookUrl}</div>
        </div>
      </div>
      <nav className="tabs" aria-label={he.admin.purchases.title} style={{ marginBottom: 22 }}>
        {TABS.map((t) => (
          <Link key={t.key} href={`/admin/purchases?tab=${t.key}`} aria-current={tab === t.key ? "page" : undefined}>
            {t.label}
          </Link>
        ))}
      </nav>
      {tab === "mappings" ? <Mappings /> : tab === "setup" ? <Setup /> : <Log status={sp.status} page={Number(sp.page) || 1} />}
    </>
  );
}

async function Log({ status, page }: { status?: string; page: number }) {
  const st = STATUSES.find((s) => s === status);
  const where: SQL | undefined = st ? eq(webhookEvents.status, st) : undefined;
  const [rows, counts] = await Promise.all([
    db
      .select({ ev: webhookEvents, courseTitle: courses.title })
      .from(webhookEvents)
      .leftJoin(courses, eq(courses.id, webhookEvents.courseId))
      .where(where)
      .orderBy(desc(webhookEvents.createdAt))
      .limit(PAGE + 1)
      .offset((page - 1) * PAGE),
    db.select({ status: webhookEvents.status, n: count() }).from(webhookEvents).groupBy(webhookEvents.status),
  ]);
  const byStatus = Object.fromEntries(counts.map((c) => [c.status, c.n]));
  const total = counts.reduce((n, c) => n + c.n, 0);
  const hasMore = rows.length > PAGE;
  const href = (s?: string, p?: number) => `/admin/purchases?tab=log${s ? `&status=${s}` : ""}${p && p > 1 ? `&page=${p}` : ""}`;

  return (
    <>
      <div className="toolbar">
        <div className="filters" role="group" aria-label={he.admin.purchases.status}>
          <Link href={href()} className="chip" aria-current={!st ? "page" : undefined}>
            {he.admin.purchases.filterAll} <span className="num">{total}</span>
          </Link>
          {STATUSES.filter((s) => byStatus[s]).map((s) => (
            <Link key={s} href={href(s)} className="chip" aria-current={st === s ? "page" : undefined}>
              {he.admin.purchases.statuses[s]} <span className="num">{byStatus[s]}</span>
            </Link>
          ))}
        </div>
      </div>
      {(byStatus.failed ?? 0) > 0 && !st ? (
        <div className="banner err">
          <span className="hstack"><Icon name="alert" size={16} />{he.admin.purchases.unmappedHint}</span>
          <Link href={href("failed")} className="btn sm">{he.admin.purchases.statuses.failed}</Link>
        </div>
      ) : null}
      <section className="card">
        {rows.length === 0 ? (
          <p className="empty" style={{ margin: 16 }}>{he.admin.purchases.empty}</p>
        ) : (
          <div className="tscroll">
            <table className="t">
              <thead>
                <tr>
                  <th>{he.admin.purchases.time}</th>
                  <th>{he.admin.purchases.event}</th>
                  <th>{he.admin.purchases.email}</th>
                  <th>{he.admin.purchases.product}</th>
                  <th>{he.admin.purchases.status}</th>
                  <th>{he.admin.purchases.error}</th>
                  <th className="end"><span className="sr">{he.common.actions}</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, PAGE).map(({ ev, courseTitle }) => (
                  <tr key={ev.id} data-testid="webhook-row">
                    <td className="num mut nowrap">{fmtDateTime(ev.createdAt)}</td>
                    <td className="nowrap">
                      {ev.eventType === "refund" ? "החזר" : "רכישה"} <span className="mut2 small ltr">{ev.provider}</span>
                    </td>
                    <td><span className="ltr">{ev.email ?? "—"}</span></td>
                    <td>
                      <span className="ltr mut">{ev.externalProductId ?? "—"}</span>
                      {courseTitle ? <> → {courseTitle}</> : null}
                    </td>
                    <td className="nowrap">
                      <WebhookStatusTag status={ev.status} />
                      {ev.attempts > 1 ? <span className="mut2 small num"> ×{ev.attempts}</span> : null}
                    </td>
                    <td className="err-cell">{ev.error ?? ""}</td>
                    <td className="end">{(ev.status === "failed" || (ev.provider === "grow" && ev.status === "processed" && ev.invoiceStatus === "failed")) ? <RetryButton id={ev.id} /> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {page > 1 || hasMore ? (
        <div className="hstack" style={{ marginTop: 14 }}>
          {page > 1 ? <Link className="btn sm" href={href(st, page - 1)}>{he.common.prev}</Link> : null}
          {hasMore ? <Link className="btn sm" href={href(st, page + 1)}>{he.common.next}</Link> : null}
        </div>
      ) : null}
    </>
  );
}

async function Mappings() {
  const [rows, courseList] = await Promise.all([
    db
      .select({ m: productMappings, courseTitle: courses.title })
      .from(productMappings)
      .innerJoin(courses, eq(courses.id, productMappings.courseId))
      .orderBy(asc(productMappings.provider), asc(productMappings.externalProductId)),
    db.select({ id: courses.id, title: courses.title }).from(courses).orderBy(asc(courses.position), asc(courses.title)),
  ]);
  return (
    <div className="vstack lg">
      <section className="card pad">
        <MappingForm courses={courseList} />
      </section>
      <section className="card">
        {rows.length === 0 ? (
          <p className="empty" style={{ margin: 16 }}>{he.admin.purchases.noMappings}</p>
        ) : (
          <div className="tscroll">
            <table className="t">
              <thead>
                <tr>
                  <th>{he.admin.purchases.provider}</th>
                  <th>{he.admin.purchases.externalProduct}</th>
                  <th>{he.admin.purchases.course}</th>
                  <th className="end"><span className="sr">{he.common.actions}</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ m, courseTitle }) => (
                  <tr key={m.id}>
                    <td className="ltr">{m.provider}</td>
                    <td className="ltr">{m.externalProductId}</td>
                    <td>{courseTitle}</td>
                    <td className="end"><DeleteMappingButton id={m.id} label={m.externalProductId} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function Setup() {
  const base = env.appUrl().replace(/\/$/, "");
  const secretSet = !!env.webhookSecret() && !/^placeholder/i.test(env.webhookSecret());
  const hmacSet = !!env.webhookHmacSecret();
  const example = JSON.stringify(
    { event: "purchase", provider: "greeninvoice", transaction_id: "abc-123", email: "buyer@example.com", name: "ישראל ישראלי", phone: "050-0000000", product_id: "course-video-101", amount: 490, currency: "ILS" },
    null,
    2,
  );
  return (
    <div className="two" style={{ alignItems: "start", gap: 16 }}>
      <section className="card pad vstack">
        <div className="field" style={{ margin: 0 }}>
          <span className="label">{he.admin.purchases.webhookUrl}</span>
          <CopyField value={`${base}/api/webhooks/purchase`} label={he.admin.purchases.webhookUrl} />
        </div>
        <div className="field" style={{ margin: 0 }}>
          <span className="label">{he.admin.purchases.refundUrl}</span>
          <CopyField value={`${base}/api/webhooks/refund`} label={he.admin.purchases.refundUrl} />
        </div>
        <div className="field" style={{ margin: 0 }}>
          <span className="label">{he.admin.purchases.header}</span>
          <div className="hstack">
            <code className="ltr">X-Webhook-Secret</code>
            {/* The secret itself is never displayed. */}
            <span className={secretSet ? "tag ok" : "tag err"} data-testid="secret-status">
              {he.admin.purchases.secretStatus}: {secretSet ? he.common.configured : he.common.notConfigured}
            </span>
          </div>
        </div>
        <div className="field" style={{ margin: 0 }}>
          <span className="label">{he.admin.purchases.hmac}</span>
          <div className="hstack">
            <code className="ltr">X-Signature: sha256=&lt;hex&gt;</code>
            <span className={hmacSet ? "tag ok" : "tag mut2"}>{hmacSet ? he.common.configured : he.common.notConfigured}</span>
          </div>
        </div>
        <div className="field" style={{ margin: 0 }}>
          <span className="label">{he.admin.purchases.payload}</span>
          <pre className="codebox" style={{ display: "block", whiteSpace: "pre", overflowX: "auto", margin: 0, direction: "ltr", fontSize: 13 }}>{example}</pre>
        </div>
      </section>
      <section className="card pad">
        <h2 className="h2" style={{ marginBottom: 12 }}>{he.admin.purchases.setup}</h2>
        <ol className="steps">
          {he.admin.purchases.zapierSteps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </section>
    </div>
  );
}
