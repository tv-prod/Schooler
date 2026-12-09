/**
 * Seed: admin users from ADMIN_EMAILS + one demo course (2 chapters, 4 lessons, sample blocks).
 * Idempotent. Run: npm run db:seed
 * If SEED_PASSWORD is set (local/preview only) admins + a demo student get that password.
 */
import { config } from "dotenv";
config({ path: [".env.local", ".env"] });

import { hashPassword } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const { users, accounts, courses, modules, lessons, lessonBlocks, enrollments, productMappings } = schema;

async function main() {
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const pool = new Pool({ connectionString: url });
  const db = drizzle(pool, { schema });
  const password = process.env.SEED_PASSWORD || "";
  const pwHash = password ? await hashPassword(password) : null;

  async function upsertUser(email: string, name: string, role: "admin" | "student") {
    email = email.trim().toLowerCase();
    let u = await db.query.users.findFirst({ where: eq(users.email, email) });
    if (!u) {
      [u] = await db.insert(users).values({ email, name, role, emailVerified: true }).returning();
      console.log(`+ ${role} ${email}`);
    } else if (u.role !== role && role === "admin") {
      await db.update(users).set({ role }).where(eq(users.id, u.id));
      console.log(`~ promoted ${email} to admin`);
    }
    if (pwHash) {
      const acc = await db.query.accounts.findFirst({ where: and(eq(accounts.userId, u.id), eq(accounts.providerId, "credential")) });
      if (!acc) await db.insert(accounts).values({ userId: u.id, accountId: u.id, providerId: "credential", password: pwHash });
    }
    return u;
  }

  const adminEmails = (process.env.ADMIN_EMAILS || "").split(",").map((e) => e.trim()).filter(Boolean);
  for (const e of adminEmails) await upsertUser(e, e.split("@")[0], "admin");

  const slug = "video-101";
  let course = await db.query.courses.findFirst({ where: eq(courses.slug, slug) });
  if (!course) {
    [course] = await db
      .insert(courses)
      .values({
        slug,
        title: "צילום ועריכת וידאו 101",
        subtitle: "מהטלפון ועד סרטון מקצועי",
        description: "## על הקורס\nקורס דמו שנוצר אוטומטית. **ערכו** או מחקו אותו מהאדמין.\n- צילום\n- תאורה\n- עריכה",
        status: "published",
        accessDurationDays: 365,
        position: 0,
      })
      .returning();
    const [m1, m2] = await db
      .insert(modules)
      .values([
        { courseId: course.id, title: "פרק 1: יסודות הצילום", position: 0 },
        { courseId: course.id, title: "פרק 2: עריכה", position: 1 },
      ])
      .returning();
    const [l1, l2, l3, l4] = await db
      .insert(lessons)
      .values([
        { moduleId: m1.id, title: "ברוכים הבאים", position: 0, lessonType: "video", isPreview: true },
        { moduleId: m1.id, title: "קומפוזיציה ותאורה", position: 1, lessonType: "video" },
        { moduleId: m2.id, title: "דף עבודה: תכנון צילום", position: 0, lessonType: "pdf" },
        { moduleId: m2.id, title: "סיכום וטיפים", position: 1, lessonType: "text" },
      ])
      .returning();
    await db.insert(lessonBlocks).values([
      { lessonId: l1.id, position: 0, type: "video", bunnyVideoId: "00000000-0000-0000-0000-000000000001", bunnyStatus: "ready", durationSeconds: 120 },
      { lessonId: l1.id, position: 1, type: "text", content: "בשיעור הזה נכיר את **הציוד הבסיסי** ואת מבנה הקורס ✨" },
      { lessonId: l2.id, position: 0, type: "video", bunnyVideoId: "00000000-0000-0000-0000-000000000002", bunnyStatus: "ready", durationSeconds: 300 },
      { lessonId: l3.id, position: 0, type: "text", content: "הורידו את דף העבודה מהקבצים המצורפים ומלאו אותו לפני השיעור הבא." },
      { lessonId: l4.id, position: 0, type: "text", content: "## טיפים לסיום\n- צלמו לרוחב\n- נקו את העדשה\n- **תאורה טבעית** מנצחת" },
    ]);
    await db
      .insert(productMappings)
      .values({ provider: "greeninvoice", externalProductId: "course-video-101", courseId: course.id })
      .onConflictDoNothing();
    console.log(`+ demo course ${slug}`);
  }

  if (pwHash) {
    const student = await upsertUser("student@example.com", "תלמיד לדוגמה", "student");
    await db
      .insert(enrollments)
      .values({ userId: student.id, courseId: course.id, status: "active", source: "manual" })
      .onConflictDoNothing();
  }

  await pool.end();
  console.log("seed done");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
