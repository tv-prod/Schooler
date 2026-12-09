import { asc } from "drizzle-orm";
import Link from "next/link";
import { db } from "@/db";
import { courses } from "@/db/schema";
import { EnrollmentStatusTag } from "@/components/admin/status-tags";
import { AddStudentButton, DrawerNav, DrawerShell, NoEnrollmentActions, StudentActions } from "@/components/admin/students";
import { Icon } from "@/components/ui/icon";
import { ProgressRing } from "@/components/ui/progress";
import { fmtDate, fmtRelative, toDateInput } from "@/lib/format";
import { he } from "@/lib/i18n/he";
import { learningStatus } from "@/lib/queries/progress";
import { enrollmentDetail, listStudents, STUDENT_STATUSES, type StudentFilter } from "@/lib/queries/students";
import { requireAdmin } from "@/lib/session";

export const metadata = { title: he.admin.students.title };
const t = he.admin.students;
const UUID = /^[0-9a-f-]{36}$/i;
const LS_TAG: Record<string, [string, string]> = {
  not_started: ["mut2", t.panel.notStarted],
  active: ["ok", t.panel.active],
  slowed: ["warn", t.panel.slowed],
  stuck: ["err", t.panel.stuck],
  completed: ["wait", t.panel.completed],
};

type SP = { q?: string; course?: string; status?: string; enr?: string; user?: string };

export default async function StudentsPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdmin();
  const sp = await searchParams;
  const filter: StudentFilter = {
    q: sp.q?.slice(0, 100),
    courseId: sp.course && UUID.test(sp.course) ? sp.course : undefined,
    status: STUDENT_STATUSES.find((s) => s === sp.status),
  };
  const [rows, courseList] = await Promise.all([
    listStudents(filter),
    db.select({ id: courses.id, title: courses.title }).from(courses).orderBy(asc(courses.position), asc(courses.title)),
  ]);
  const qs = new URLSearchParams();
  if (filter.q) qs.set("q", filter.q);
  if (filter.courseId) qs.set("course", filter.courseId);
  if (filter.status) qs.set("status", filter.status);
  const base = `/admin/students${qs.size ? `?${qs}` : ""}`;
  const withParam = (k: string, v: string) => {
    const n = new URLSearchParams(qs);
    n.set(k, v);
    return `/admin/students?${n}`;
  };

  return (
    <>
      <div className="head">
        <div>
          <h1 className="h1">{t.title}</h1>
          <div className="sub">{rows.length === 1 ? "שורה אחת" : `${rows.length} שורות`}</div>
        </div>
        <div className="head-tools">
          <a href={`/api/admin/students/export${qs.size ? `?${qs}` : ""}`} className="btn" download>
            <Icon name="download" size={16} />
            {t.exportCsv}
          </a>
          <AddStudentButton courses={courseList} />
        </div>
      </div>

      <form className="toolbar" role="search" action="/admin/students">
        <div className="hstack" style={{ gap: 8, flex: 1 }}>
          <div className="insearch">
            <Icon name="search" size={16} />
            <label htmlFor="sq" className="sr">{he.common.search}</label>
            <input id="sq" name="q" className="fld boxed" defaultValue={filter.q} placeholder={he.admin.searchPlaceholder} />
          </div>
          <label htmlFor="sc" className="sr">{t.course}</label>
          <select id="sc" name="course" className="fld boxed" defaultValue={filter.courseId ?? ""} style={{ width: "auto" }}>
            <option value="">{t.allCourses}</option>
            {courseList.map((c) => (
              <option key={c.id} value={c.id}>{c.title}</option>
            ))}
          </select>
          <label htmlFor="ss" className="sr">{t.status}</label>
          <select id="ss" name="status" className="fld boxed" defaultValue={filter.status ?? ""} style={{ width: "auto" }}>
            <option value="">{t.allStatuses}</option>
            {STUDENT_STATUSES.map((s) => (
              <option key={s} value={s}>{t.statusFilter[s]}</option>
            ))}
          </select>
          <button className="btn">{t.filter}</button>
          {qs.size ? <Link href="/admin/students" className="btn ghost">{he.common.all}</Link> : null}
        </div>
      </form>

      <section className="card">
        {rows.length === 0 ? (
          <p className="empty" style={{ margin: 16 }}>{t.empty}</p>
        ) : (
          <div className="tscroll">
            <table className="t">
              <thead>
                <tr>
                  <th>{t.name}</th>
                  <th>{t.email}</th>
                  <th className="hide-sm">{t.phone}</th>
                  <th>{t.course}</th>
                  <th>{t.status}</th>
                  <th>{t.progress}</th>
                  <th className="hide-sm">{t.joined}</th>
                  <th className="hide-sm">{t.lastSeen}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const key = r.enrollment?.id ?? r.user.id;
                  const href = r.enrollment ? withParam("enr", r.enrollment.id) : withParam("user", r.user.id);
                  return (
                    <tr key={key} data-testid="student-row">
                      <td>
                        {r.user.name || <span className="mut2">—</span>}
                        {r.user.status === "blocked" ? <> <span className="tag err">{he.student.blocked}</span></> : null}
                      </td>
                      <td><span className="ltr">{r.user.email}</span></td>
                      <td className="hide-sm"><span className="ltr">{r.user.phone ?? ""}</span></td>
                      <td>{r.course?.title ?? <span className="mut2">{t.noCourse}</span>}</td>
                      <td>{r.enrollment ? <EnrollmentStatusTag status={r.enrollment.status} expired={r.expired} /> : null}</td>
                      <td>
                        <Link href={href} scroll={false} className="btn ghost sm" title={`${t.viewProgress}: ${r.user.email}`}>
                          <Icon name="eye" size={14} />
                          <span className="sr">{t.viewProgress}: {r.user.email} </span>
                          {r.enrollment ? <span className="num">{r.done}/{r.total}</span> : null}
                        </Link>
                      </td>
                      <td className="hide-sm num mut">{r.enrollment ? fmtDate(r.enrollment.joinedAt) : ""}</td>
                      <td className="hide-sm mut">{fmtRelative(r.lastSeen)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {sp.enr && UUID.test(sp.enr) ? <EnrollmentDrawer id={sp.enr} rows={rows.map((r) => r.enrollment?.id ?? null)} closeHref={base} withParam={withParam} /> : null}
      {sp.user && UUID.test(sp.user) ? <UserDrawer row={rows.find((r) => r.user.id === sp.user && !r.enrollment)} closeHref={base} /> : null}
    </>
  );
}

async function EnrollmentDrawer({ id, rows, closeHref, withParam }: { id: string; rows: (string | null)[]; closeHref: string; withParam: (k: string, v: string) => string }) {
  const d = await enrollmentDetail(id);
  if (!d) return null;
  const ids = rows.filter(Boolean) as string[];
  const i = ids.indexOf(id);
  const prev = i > 0 ? withParam("enr", ids[i - 1]) : null;
  const next = i >= 0 && i < ids.length - 1 ? withParam("enr", ids[i + 1]) : null;
  const percent = d.total ? Math.round((d.done / d.total) * 100) : 0;
  const ls = learningStatus(d.done, d.total, d.lastViewed);
  const [cls, label] = LS_TAG[ls];
  const expired = d.enrollment.status === "active" && !!d.enrollment.expiresAt && d.enrollment.expiresAt <= new Date();
  return (
    <DrawerShell closeHref={closeHref} title={`${d.user.name || d.user.email} · ${d.course.title}`}>
      <div className="drawer-h">
        <div style={{ minWidth: 0 }}>
          <div className="ell" style={{ fontWeight: 600 }}>{d.user.name || d.user.email}</div>
          <div className="mut small ell">{d.course.title}</div>
        </div>
        <DrawerNav prev={prev} next={next} close={closeHref} />
      </div>
      <div className="drawer-b">
        <div className="hstack" style={{ gap: 16, alignItems: "center", flexWrap: "nowrap" }}>
          <ProgressRing percent={percent} label={t.progress} />
          <dl className="vstack" style={{ gap: 6, margin: 0, fontSize: 14 }}>
            <div className="hstack" style={{ gap: 6 }}><dt className="mut">{t.panel.joined}:</dt><dd style={{ margin: 0 }} className="num">{fmtDate(d.enrollment.joinedAt)}</dd></div>
            <div className="hstack" style={{ gap: 6 }}><dt className="mut">{t.panel.lastLogin}:</dt><dd style={{ margin: 0 }}>{fmtRelative(d.user.lastLoginAt)}</dd></div>
            <div className="hstack" style={{ gap: 6 }}><dt className="mut">{t.panel.learningStatus}:</dt><dd style={{ margin: 0 }}><span className={`tag ${cls}`}>{label}</span></dd></div>
            <div className="hstack" style={{ gap: 6 }}>
              <dt className="mut">{t.status}:</dt>
              <dd style={{ margin: 0 }}><EnrollmentStatusTag status={d.enrollment.status} expired={expired} /></dd>
            </div>
          </dl>
        </div>
        <div className="mut small ltr" style={{ textAlign: "end" }}>{d.user.email}{d.user.phone ? ` · ${d.user.phone}` : ""}</div>
        <StudentActions
          enrollmentId={d.enrollment.id}
          userId={d.user.id}
          enrollmentStatus={d.enrollment.status}
          userBlocked={d.user.status === "blocked"}
          expiresAt={toDateInput(d.enrollment.expiresAt)}
        />
        <div>
          <h3 className="h2" style={{ fontSize: 15, marginBottom: 8 }}>{t.panel.chapters}</h3>
          <div className="vstack" style={{ gap: 6 }}>
            {d.chapters.map((c) => {
              const cd = c.lessons.filter((l) => l.done).length;
              return (
                <details key={c.id} className="card" open={c.lessons.some((l) => l.percent > 0 && !l.done)}>
                  <summary className="chap-btn" style={{ listStyle: "none", cursor: "pointer" }}>
                    <span className="grow">{c.title}</span>
                    <span className="count num">{cd}/{c.lessons.length}</span>
                  </summary>
                  <ul style={{ listStyle: "none", margin: 0, padding: "0 12px 10px", display: "flex", flexDirection: "column", gap: 8 }}>
                    {c.lessons.map((l) => (
                      <li key={l.id} className="vstack" style={{ gap: 4 }}>
                        <div className="hstack between small">
                          <span className="ell" style={{ flex: 1 }}>{l.title}</span>
                          <span className={l.done ? "ok num" : "mut num"}>{l.percent}%</span>
                        </div>
                        <div className={"bar thick" + (l.done ? " done" : "")}><span style={{ width: `${l.percent}%` }} /></div>
                      </li>
                    ))}
                  </ul>
                </details>
              );
            })}
          </div>
        </div>
      </div>
    </DrawerShell>
  );
}

function UserDrawer({ row, closeHref }: { row: Awaited<ReturnType<typeof listStudents>>[number] | undefined; closeHref: string }) {
  if (!row) return null;
  return (
    <DrawerShell closeHref={closeHref} title={row.user.email}>
      <div className="drawer-h">
        <div style={{ minWidth: 0 }}>
          <div className="ell" style={{ fontWeight: 600 }}>{row.user.name || row.user.email}</div>
          <div className="mut small">{t.noCourse}</div>
        </div>
        <DrawerNav prev={null} next={null} close={closeHref} />
      </div>
      <div className="drawer-b">
        <div className="mut small ltr">{row.user.email}</div>
        <NoEnrollmentActions userId={row.user.id} userBlocked={row.user.status === "blocked"} />
      </div>
    </DrawerShell>
  );
}
