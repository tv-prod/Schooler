import "server-only";
import { hashPassword } from "better-auth/crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { accounts, courses, enrollments, users } from "@/db/schema";
import { generateTempPassword } from "@/lib/crypto";

/**
 * Find the user by (normalized) email or create one with a strong temporary password
 * (must_change_password=true). Existing users keep their password.
 * emailVerified=true because the address came from a paid order / an admin — this also keeps
 * Better Auth's magic-link verification from treating the account as unproven.
 */
export async function ensureUser(input: { email: string; name?: string; phone?: string | null }) {
  const email = input.email.trim().toLowerCase();
  const existing = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (existing) {
    // Fill in missing profile fields, never overwrite what the student already has.
    const patch: Partial<typeof users.$inferInsert> = {};
    if (!existing.name && input.name) patch.name = input.name;
    if (!existing.phone && input.phone) patch.phone = input.phone;
    if (Object.keys(patch).length) await db.update(users).set(patch).where(eq(users.id, existing.id));
    return { user: existing, created: false, tempPassword: null as string | null };
  }
  const tempPassword = generateTempPassword();
  const hash = await hashPassword(tempPassword);
  const user = await db.transaction(async (tx) => {
    const [u] = await tx
      .insert(users)
      .values({ email, name: input.name ?? "", phone: input.phone ?? null, emailVerified: true, mustChangePassword: true, role: "student" })
      .onConflictDoNothing()
      .returning();
    if (!u) return null; // created concurrently
    await tx.insert(accounts).values({ userId: u.id, accountId: u.id, providerId: "credential", password: hash });
    return u;
  });
  if (!user) {
    const u = await db.query.users.findFirst({ where: eq(users.email, email) });
    return { user: u!, created: false, tempPassword: null };
  }
  return { user, created: true, tempPassword };
}

/** Upsert the enrollment to active (reactivates removed students). joined_at never changes. */
export async function grantAccess(userId: string, courseId: string, source: "webhook" | "zapier" | "manual" | "import") {
  const course = await db.query.courses.findFirst({ where: eq(courses.id, courseId), columns: { accessDurationDays: true } });
  const now = new Date();
  const expiresAt = course?.accessDurationDays ? new Date(now.getTime() + course.accessDurationDays * 86400_000) : null;
  const [row] = await db
    .insert(enrollments)
    .values({ userId, courseId, status: "active", source, joinedAt: now, startsAt: now, expiresAt })
    .onConflictDoUpdate({
      target: [enrollments.userId, enrollments.courseId],
      set: { status: "active", startsAt: now, expiresAt, removedAt: null, updatedAt: now, source: sql`${enrollments.source}` },
    })
    .returning();
  return row;
}

export async function removeAccess(userId: string, courseId: string) {
  const now = new Date();
  const rows = await db
    .update(enrollments)
    .set({ status: "removed", removedAt: now, updatedAt: now })
    .where(and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId)))
    .returning({ id: enrollments.id });
  return rows.length > 0;
}
