import { he } from "@/lib/i18n/he";

const ENROLL: Record<string, string> = { active: "tag-ok", removed: "", blocked: "tag-err", interested: "tag-accent" };
const WEBHOOK: Record<string, string> = { processed: "tag-ok", duplicate: "", failed: "tag-err", received: "tag-wait", ignored: "tag-warn" };

export function EnrollmentStatusTag({ status, expired }: { status: string; expired?: boolean }) {
  if (status === "active" && expired) return <span className="tag tag-warn">{he.student.expired}</span>;
  return <span className={`tag ${ENROLL[status] ?? ""}`}>{he.admin.enrollmentStatus[status] ?? status}</span>;
}

export function WebhookStatusTag({ status }: { status: string }) {
  return <span className={`tag ${WEBHOOK[status] ?? ""}`}>{he.admin.purchases.statuses[status] ?? status}</span>;
}

export function CourseStatusTag({ status }: { status: string }) {
  return status === "published" ? (
    <span className="tag tag-ok">{he.admin.courses.published}</span>
  ) : (
    <span className="tag">{he.admin.courses.draft}</span>
  );
}
