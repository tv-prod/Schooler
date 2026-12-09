import { and, count, desc, eq, gte } from "drizzle-orm";
import { Activity, GraduationCap, ShoppingBag, Users } from "lucide-react";
import Link from "next/link";
import { db } from "@/db";
import { courses, enrollments, users, webhookEvents } from "@/db/schema";
import { WebhookStatusTag } from "@/components/admin/status-tags";
import { fmtDateTime, fmtNumber } from "@/lib/format";
import { he } from "@/lib/i18n/he";
import { averageCompletion } from "@/lib/queries/progress";
import { requireAdmin } from "@/lib/session";

export const metadata = { title: he.admin.dashboard.title };

export default async function Dashboard() {
  await requireAdmin();
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const [[students], [active], [purchases], avg, recent] = await Promise.all([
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
  ]);

  const kpis = [
    { label: he.admin.dashboard.students, value: fmtNumber(students.n), icon: Users },
    { label: he.admin.dashboard.activeEnrollments, value: fmtNumber(active.n), icon: GraduationCap },
    { label: he.admin.dashboard.purchasesMonth, value: fmtNumber(purchases.n), icon: ShoppingBag },
    { label: he.admin.dashboard.avgCompletion, value: `${avg}%`, icon: Activity },
  ];

  return (
    <>
      <div className="page-head">
        <h1>{he.admin.dashboard.title}</h1>
      </div>
      <section className="kpis" aria-label={he.admin.dashboard.title}>
        {kpis.map((k) => (
          <div key={k.label} className="card kpi">
            <div className="kpi-label"><k.icon aria-hidden />{k.label}</div>
            <div className="kpi-value">{k.value}</div>
          </div>
        ))}
      </section>
      <section className="card">
        <div className="card-head">
          <h2>{he.admin.dashboard.recentPurchases}</h2>
          <Link href="/admin/purchases" className="btn btn-ghost btn-sm">{he.admin.purchases.log}</Link>
        </div>
        {recent.length === 0 ? (
          <p className="table-empty">{he.admin.dashboard.noPurchases}</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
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
                    <td className="num">{fmtDateTime(ev.createdAt)}</td>
                    <td><span className="ltr">{ev.email ?? "—"}</span></td>
                    <td>{courseTitle ?? <span className="muted ltr">{ev.externalProductId}</span>}</td>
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
