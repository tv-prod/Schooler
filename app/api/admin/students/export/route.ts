import { NextResponse } from "next/server";
import { audit } from "@/lib/audit";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { he } from "@/lib/i18n/he";
import { listStudents, STUDENT_STATUSES } from "@/lib/queries/students";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

/** CSV-safe cell: quotes + neutralises spreadsheet formulas (=, +, -, @). */
function cell(v: unknown) {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || user.status !== "active") return new NextResponse(null, { status: 403 });
  const u = new URL(req.url);
  const courseId = u.searchParams.get("course") ?? undefined;
  const rows = await listStudents(
    {
      q: u.searchParams.get("q")?.slice(0, 100) ?? undefined,
      courseId: courseId && /^[0-9a-f-]{36}$/i.test(courseId) ? courseId : undefined,
      status: STUDENT_STATUSES.find((s) => s === u.searchParams.get("status")),
    },
    20000,
  );
  const t = he.admin.students;
  const header = [t.name, t.email, t.phone, t.course, t.status, t.progress, "%", t.joined, t.expiresAt, t.lastSeen];
  const lines = rows.map((r) => {
    const status = !r.enrollment ? "" : r.expired ? he.student.expired : (he.admin.enrollmentStatus[r.enrollment.status] ?? r.enrollment.status);
    return [
      r.user.name,
      r.user.email,
      r.user.phone ?? "",
      r.course?.title ?? "",
      r.user.status === "blocked" ? he.student.blocked : status,
      r.enrollment ? `${r.done}/${r.total}` : "",
      r.enrollment && r.total ? Math.round((r.done / r.total) * 100) : "",
      r.enrollment ? fmtDate(r.enrollment.joinedAt) : "",
      r.enrollment?.expiresAt ? fmtDate(r.enrollment.expiresAt) : "",
      r.lastSeen ? fmtDateTime(r.lastSeen) : "",
    ]
      .map(cell)
      .join(",");
  });
  await audit({ actorUserId: user.id, action: "students.export_csv", meta: { rows: rows.length } });
  // BOM so Excel opens Hebrew correctly.
  const csv = "﻿" + [header.map(cell).join(","), ...lines].join("\r\n");
  const name = `students-${new Date().toISOString().slice(0, 10)}.csv`;
  return new NextResponse(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
}
