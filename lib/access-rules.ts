/**
 * Pure access rules (spec §8). Every content route calls these *on the server*
 * before producing lesson content, attachments or a signed video URL.
 */
export type AccessUser = { id: string; role: "admin" | "student"; status: "active" | "blocked" } | null;
export type AccessCourse = { status: "draft" | "published" };
export type AccessEnrollment = {
  status: "active" | "removed" | "blocked" | "interested";
  startsAt: Date;
  expiresAt: Date | null;
  joinedAt: Date;
} | null;
export type AccessLesson = { isPreview: boolean; dripType: "none" | "days_after_join" | "fixed_date"; dripValue: string | null } | null;

export type AccessReason =
  | "admin"
  | "enrolled"
  | "preview"
  | "no_session"
  | "blocked"
  | "not_found"
  | "expired"
  | "removed"
  | "no_enrollment"
  | "drip_locked";

export type AccessDecision = { allowed: boolean; reason: AccessReason; opensAt?: Date };

export function enrollmentIsActive(e: AccessEnrollment, now = new Date()) {
  return !!e && e.status === "active" && e.startsAt.getTime() <= now.getTime() && (!e.expiresAt || e.expiresAt.getTime() > now.getTime());
}

/** When does a drip lesson open for this enrollment? null = already open / no drip. */
export function dripOpensAt(lesson: NonNullable<AccessLesson>, e: AccessEnrollment): Date | null {
  if (lesson.dripType === "none" || !lesson.dripValue) return null;
  if (lesson.dripType === "fixed_date") {
    const d = new Date(lesson.dripValue);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const days = Number(lesson.dripValue);
  if (!e || !Number.isFinite(days) || days <= 0) return null;
  return new Date(e.joinedAt.getTime() + days * 24 * 3600 * 1000);
}

export function decideCourseAccess(args: {
  user: AccessUser;
  course: AccessCourse | null;
  enrollment: AccessEnrollment;
  lesson?: AccessLesson;
  now?: Date;
}): AccessDecision {
  const { user, course, enrollment, lesson = null, now = new Date() } = args;
  if (!user) return { allowed: false, reason: "no_session" };
  if (user.status === "blocked") return { allowed: false, reason: "blocked" };
  if (!course) return { allowed: false, reason: "not_found" };
  if (user.role === "admin") return { allowed: true, reason: "admin" };
  // Draft courses are invisible to non-admins.
  if (course.status !== "published") return { allowed: false, reason: "not_found" };

  if (enrollmentIsActive(enrollment, now)) {
    if (lesson) {
      const opensAt = dripOpensAt(lesson, enrollment);
      if (opensAt && opensAt.getTime() > now.getTime() && !lesson.isPreview) {
        return { allowed: false, reason: "drip_locked", opensAt };
      }
    }
    return { allowed: true, reason: "enrolled" };
  }
  if (lesson?.isPreview) return { allowed: true, reason: "preview" };
  if (enrollment?.status === "active" && enrollment.expiresAt && enrollment.expiresAt.getTime() <= now.getTime()) {
    return { allowed: false, reason: "expired" };
  }
  if (enrollment && (enrollment.status === "removed" || enrollment.status === "blocked")) return { allowed: false, reason: "removed" };
  return { allowed: false, reason: "no_enrollment" };
}
