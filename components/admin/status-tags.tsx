import { he } from "@/lib/i18n/he";

// TV OS .tag variants: ok / err / wait / mut2 (+ warn from academy.css)
const ENROLL: Record<string, string> = { active: "ok", removed: "mut2", blocked: "err", interested: "wait" };
const WEBHOOK: Record<string, string> = { processed: "ok", duplicate: "mut2", failed: "err", received: "wait", ignored: "warn" };

export function EnrollmentStatusTag({ status, expired }: { status: string; expired?: boolean }) {
  if (status === "active" && expired) return <span className="tag warn">{he.student.expired}</span>;
  return <span className={`tag ${ENROLL[status] ?? ""}`}>{he.admin.enrollmentStatus[status] ?? status}</span>;
}

export function WebhookStatusTag({ status }: { status: string }) {
  return <span className={`tag ${WEBHOOK[status] ?? ""}`}>{he.admin.purchases.statuses[status] ?? status}</span>;
}

export function CourseStatusTag({ status }: { status: string }) {
  return status === "published" ? <span className="tag ok">{he.admin.courses.published}</span> : <span className="tag mut2">{he.admin.courses.draft}</span>;
}
