import { and, count, desc, eq, gte } from "drizzle-orm";
import Link from "next/link";
import { db } from "@/db";
import { courses, enrollments, users, webhookEvents } from "@/db/schema";
import { WebhookStatusTag } from "@/components/admin/status-tags";
import { Icon } from "@/components/ui/icon";
import { fmtDateTime, fmtNumber } from "@/lib/format";
import { he } from "@/lib/i18n/he";
import { averageCompletion } from "@/lib/queries/progress";
import { requireAdmin } from "@/lib/session";
import { countStatuses, runChecks } from "@/lib/setup/checks";

export const metadata = { title: he.admin.dashboard.title };

export default async function Dashboard() {
  await requireAdmin();
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const [[students], [active], [purchases], avg, recent, setup] = await Promise.all([
    db.select({ n: count() }).from(users).where(eq(users.role, "student")),
    db.select({ n: count() }).from(enrollments).where(eq(enrollments.status, "active")),
    db
      .select({ n: count() })
      .from(webhookEvents)
      .where(and(eq(webhookEvents.eventType, "purchase"), eq(webhookEvents.status, "processed"), gte(webhookEvents.createdAt, monthStart))),
    averageCompletion(),
    db
      .select({ ev: webhookEvents, courseTitle: courses.title })
      .from(webhookEvents)
      .leftJoin(courses, eq(courses.id, webhookEvents.courseId))
      .where(eq(webhookEvents.eventType, "purchase"))
      .orderBy(desc(webhookEvents.createdAt))
      .limit(8),
    // cheap version (no calls to Bunny/Resend) — the full list lives on /admin/setup
    runChecks({ live: false }).then(countStatuses),
  ]);

  const kpis = [
    { label: he.admin.dashboard.students, value: fmtNumber(students.n), sub: "רשומים במערכת" },
    { label: he.admin.dashboard.activeEnrollments, value: fmtNumber(active.n), sub: "בכל הקורסים" },
    { label: he.admin.dashboard.purchasesMonth, value: fmtNumber(purchases.n), sub: "מתחילת החודש" },
    { label: he.admin.dashboard.avgCompletion, value: `${avg}%`, sub: "מכלל ההרשמות הפעילות" },
  ];

  return (
    <>
      <div className="head">
        <div>
          <h1 className="h1">{he.admin.dashboard.title}</h1>
          <div className="sub">{fmtDateTime(new Date())}</div>
        </div>
      </div>
      {setup.fail > 0 ? (
        <div className="banner warn setup-banner" role="status" data-testid="setup-banner">
          <span className="hstack" style={{ gap: 10 }}>
            <Icon name="alert" size={18} />
            {he.admin.setup.dashBanner(setup.fail)}
          </span>
          <Link href="/admin/setup" className="btn sm">{he.admin.setup.dashCta}</Link>
        </div>
      ) : null}
      <section className="kpis" aria-label={he.admin.dashboard.title}>
        {kpis.map((k) => (
          <div key={k.label} className="kpi">
            <div className="label">{k.label}</div>
            <div className="v">{k.value}</div>
            <div className="s">{k.sub}</div>
          </div>
        ))}
      </section>
      <section className="card">
        <div className="card-h">
          <h2 className="h2" style={{ margin: 0 }}>{he.admin.dashboard.recentPurchases}</h2>
          <Link href="/admin/purchases" className="btn ghost sm">{he.admin.purchases.log}</Link>
        </div>
        {recent.length === 0 ? (
          <p className="empty" style={{ padding: "28px 20px" }}>{he.admin.dashboard.noPurchases}</p>
        ) : (
          <div className="tscroll">
            <table className="t">
              <thead>
                <tr>
                  <th>{he.admin.purchases.time}</th>
                  <th>{he.admin.purchases.email}</th>
                  <th>{he.admin.purchases.course}</th>
                  <th>{he.admin.purchases.status}</th>
                </tr>
              </thead>
              <tbody>
                {recent.map(({ ev, courseTitle }) => (
                  <tr key={ev.id}>
                    <td className="num mut">{fmtDateTime(ev.createdAt)}</td>
                    <td><span className="ltr">{ev.email ?? "—"}</span></td>
                    <td>{courseTitle ?? <span className="mut ltr">{ev.externalProductId}</span>}</td>
                    <td><WebhookStatusTag status={ev.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
