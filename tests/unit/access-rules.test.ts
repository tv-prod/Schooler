import { describe, expect, it } from "vitest";
import { decideCourseAccess, dripOpensAt, enrollmentIsActive, type AccessEnrollment } from "@/lib/access-rules";

const now = new Date("2026-06-15T12:00:00Z");
const day = 24 * 3600 * 1000;
const student = { id: "u", role: "student" as const, status: "active" as const };
const admin = { id: "a", role: "admin" as const, status: "active" as const };
const published = { status: "published" as const };
const enr = (o: Partial<NonNullable<AccessEnrollment>> = {}): AccessEnrollment => ({
  status: "active",
  startsAt: new Date(now.getTime() - 10 * day),
  expiresAt: null,
  joinedAt: new Date(now.getTime() - 10 * day),
  ...o,
});
const lesson = (o: Partial<{ isPreview: boolean; dripType: "none" | "days_after_join" | "fixed_date"; dripValue: string | null }> = {}) => ({
  isPreview: false,
  dripType: "none" as const,
  dripValue: null,
  ...o,
});

describe("course access rules", () => {
  it("no session → denied", () => {
    expect(decideCourseAccess({ user: null, course: published, enrollment: enr(), now }).reason).toBe("no_session");
  });
  it("blocked user is denied even when enrolled", () => {
    expect(decideCourseAccess({ user: { ...student, status: "blocked" }, course: published, enrollment: enr(), now })).toEqual({ allowed: false, reason: "blocked" });
  });
  it("admins see drafts; students get not_found for drafts", () => {
    expect(decideCourseAccess({ user: admin, course: { status: "draft" }, enrollment: null, now }).allowed).toBe(true);
    expect(decideCourseAccess({ user: student, course: { status: "draft" }, enrollment: enr(), now }).reason).toBe("not_found");
  });
  it("active enrollment → enrolled", () => {
    expect(decideCourseAccess({ user: student, course: published, enrollment: enr(), now })).toEqual({ allowed: true, reason: "enrolled" });
  });
  it("expired enrollment → expired", () => {
    expect(decideCourseAccess({ user: student, course: published, enrollment: enr({ expiresAt: new Date(now.getTime() - 1) }), now }).reason).toBe("expired");
  });
  it("removed (refund) → removed, but preview lessons stay open", () => {
    const e = enr({ status: "removed" });
    expect(decideCourseAccess({ user: student, course: published, enrollment: e, lesson: lesson(), now }).reason).toBe("removed");
    expect(decideCourseAccess({ user: student, course: published, enrollment: e, lesson: lesson({ isPreview: true }), now })).toEqual({ allowed: true, reason: "preview" });
  });
  it("interested / no enrollment → no_enrollment", () => {
    expect(decideCourseAccess({ user: student, course: published, enrollment: enr({ status: "interested" }), now }).reason).toBe("no_enrollment");
    expect(decideCourseAccess({ user: student, course: published, enrollment: null, now }).reason).toBe("no_enrollment");
  });
  it("future start date is not active yet", () => {
    expect(enrollmentIsActive(enr({ startsAt: new Date(now.getTime() + day) }), now)).toBe(false);
  });
});

describe("drip", () => {
  it("days_after_join locks until joinedAt + N days", () => {
    const l = lesson({ dripType: "days_after_join", dripValue: "14" });
    const d = decideCourseAccess({ user: student, course: published, enrollment: enr(), lesson: l, now });
    expect(d.allowed).toBe(false);
    expect(d.reason).toBe("drip_locked");
    expect(d.opensAt?.getTime()).toBe(now.getTime() - 10 * day + 14 * day);
    expect(decideCourseAccess({ user: student, course: published, enrollment: enr(), lesson: lesson({ dripType: "days_after_join", dripValue: "7" }), now }).allowed).toBe(true);
  });
  it("fixed_date locks until the date", () => {
    expect(dripOpensAt(lesson({ dripType: "fixed_date", dripValue: "2026-07-01T00:00:00Z" }), enr())?.toISOString()).toBe("2026-07-01T00:00:00.000Z");
    expect(decideCourseAccess({ user: student, course: published, enrollment: enr(), lesson: lesson({ dripType: "fixed_date", dripValue: "2026-06-01" }), now }).allowed).toBe(true);
  });
  it("preview lessons ignore drip; admins ignore drip", () => {
    const l = lesson({ isPreview: true, dripType: "days_after_join", dripValue: "30" });
    expect(decideCourseAccess({ user: student, course: published, enrollment: enr(), lesson: l, now }).allowed).toBe(true);
    expect(decideCourseAccess({ user: admin, course: published, enrollment: null, lesson: lesson({ dripType: "days_after_join", dripValue: "30" }), now }).allowed).toBe(true);
  });
  it("invalid drip values never lock", () => {
    expect(dripOpensAt(lesson({ dripType: "fixed_date", dripValue: "not a date" }), enr())).toBeNull();
    expect(dripOpensAt(lesson({ dripType: "days_after_join", dripValue: "-3" }), enr())).toBeNull();
  });
});
