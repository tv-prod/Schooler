"use server";

import { and, asc, eq, inArray, max, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { attachments, courses, emailTemplates, enrollments, lessonBlocks, lessons, modules, productMappings } from "@/db/schema";
import { audit } from "@/lib/audit";
import {
  BUNNY_GUID_RE,
  bunnyConfigured,
  createVideo,
  getVideo,
  listCollections,
  listVideos,
  mapVideoStatus,
  thumbnailUrl,
  tusSignature,
} from "@/lib/bunny";
import { env } from "@/lib/env";
import { he } from "@/lib/i18n/he";
import { requireAdmin } from "@/lib/session";
import { deleteStoredFile, isValidStoredRef } from "@/lib/storage";

export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

const uuid = z.string().uuid();
const title = z.string().trim().min(1).max(200);
const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug");

function fail(error: string): ActionResult<never> {
  return { ok: false, error };
}

async function courseIdOfModule(moduleId: string) {
  const m = await db.query.modules.findFirst({ where: eq(modules.id, moduleId), columns: { courseId: true } });
  return m?.courseId ?? null;
}
async function courseIdOfLesson(lessonId: string) {
  const [r] = await db
    .select({ courseId: modules.courseId })
    .from(lessons)
    .innerJoin(modules, eq(modules.id, lessons.moduleId))
    .where(eq(lessons.id, lessonId));
  return r?.courseId ?? null;
}
function touch(courseId: string | null, lessonId?: string | null) {
  if (!courseId) return;
  revalidatePath(`/admin/courses/${courseId}`);
  if (lessonId) revalidatePath(`/admin/courses/${courseId}/lessons/${lessonId}`);
}

/* ───────────────────────── courses ───────────────────────── */

const courseForm = z.object({
  title,
  slug: slugSchema,
  subtitle: z.string().trim().max(300).optional().default(""),
  description: z.string().max(20000).optional().default(""),
  status: z.enum(["draft", "published"]).default("draft"),
  accessDurationDays: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? Number(v) : null))
    .pipe(z.number().int().min(1).max(36500).nullable()),
  defaultDeviceLimit: z.coerce.number().int().min(1).max(20).default(3),
  defaultIpLimit: z.coerce.number().int().min(1).max(100).default(5),
});

const COVER_EXT = /\.(jpe?g|png|webp|gif)$/i;

/**
 * Cover changes travel with the course form: a freshly uploaded image (stored ref) or a removal.
 * Neither → the current cover is left as it is.
 */
function readCoverChange(fd: FormData): { kind: "keep" } | { kind: "remove" } | { kind: "set"; ref: string } | null {
  const ref = String(fd.get("coverRef") ?? "").trim();
  if (ref) {
    if (ref.length > 1000 || !isValidStoredRef(ref) || !COVER_EXT.test(new URL(ref.replace(/^local:/, "https://local/")).pathname)) return null;
    return { kind: "set", ref };
  }
  return fd.get("coverRemove") === "1" ? { kind: "remove" } : { kind: "keep" };
}

const coverFileUrl = (courseId: string) => `/api/files/cover/${courseId}?v=${Date.now()}`;

function readCourseForm(fd: FormData) {
  return courseForm.safeParse({
    title: fd.get("title"),
    slug: fd.get("slug"),
    subtitle: fd.get("subtitle") ?? "",
    description: fd.get("description") ?? "",
    status: fd.get("status") ?? "draft",
    accessDurationDays: (fd.get("accessDurationDays") as string) ?? "",
    defaultDeviceLimit: fd.get("defaultDeviceLimit") ?? 3,
    defaultIpLimit: fd.get("defaultIpLimit") ?? 5,
  });
}

export async function createCourse(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = readCourseForm(fd);
  if (!parsed.success) return fail(parsed.error.issues.some((i) => i.path[0] === "slug") ? he.admin.courses.slugHelp : he.common.error);
  const cover = readCoverChange(fd);
  if (!cover) return fail(he.admin.courses.coverBadType);
  const exists = await db.query.courses.findFirst({ where: eq(courses.slug, parsed.data.slug) });
  if (exists) return fail(he.admin.courses.slugTaken);
  const [{ pos }] = await db.select({ pos: max(courses.position) }).from(courses);
  const [c] = await db
    .insert(courses)
    .values({ ...parsed.data, subtitle: parsed.data.subtitle || null, description: parsed.data.description || null, position: (pos ?? -1) + 1 })
    .returning();
  if (cover.kind === "set") await db.update(courses).set({ coverRef: cover.ref, coverUrl: coverFileUrl(c.id) }).where(eq(courses.id, c.id));
  await db.insert(modules).values({ courseId: c.id, title: "פרק 1", position: 0 });
  await audit({ actorUserId: admin.id, action: "course.create", targetType: "course", targetId: c.id, meta: { slug: c.slug } });
  revalidatePath("/admin/courses");
  redirect(`/admin/courses/${c.id}`);
}

export async function updateCourse(courseId: string, _prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!uuid.safeParse(courseId).success) return fail(he.common.error);
  const parsed = readCourseForm(fd);
  if (!parsed.success) return fail(parsed.error.issues.some((i) => i.path[0] === "slug") ? he.admin.courses.slugHelp : he.common.error);
  const clash = await db.query.courses.findFirst({ where: eq(courses.slug, parsed.data.slug) });
  if (clash && clash.id !== courseId) return fail(he.admin.courses.slugTaken);
  const cover = readCoverChange(fd);
  if (!cover) return fail(he.admin.courses.coverBadType);
  const prevCover = await db.query.courses.findFirst({ where: eq(courses.id, courseId), columns: { coverRef: true } });
  const coverSet =
    cover.kind === "set" ? { coverRef: cover.ref, coverUrl: coverFileUrl(courseId) } : cover.kind === "remove" ? { coverRef: null, coverUrl: null } : {};
  await db
    .update(courses)
    .set({ ...parsed.data, subtitle: parsed.data.subtitle || null, description: parsed.data.description || null, ...coverSet })
    .where(eq(courses.id, courseId));
  // Replaced or removed → delete the old private file.
  if (cover.kind !== "keep" && prevCover?.coverRef && prevCover.coverRef !== (cover.kind === "set" ? cover.ref : null)) {
    await deleteStoredFile(prevCover.coverRef);
  }
  await audit({ actorUserId: admin.id, action: "course.update", targetType: "course", targetId: courseId, meta: { status: parsed.data.status } });
  revalidatePath("/admin/courses");
  touch(courseId);
  return { ok: true };
}

/**
 * Deletes a cover image that was uploaded in the form but then replaced/removed before saving.
 * Only files no course, block or attachment points to can be deleted.
 */
export async function discardCoverUpload(ref: string): Promise<ActionResult> {
  await requireAdmin();
  if (typeof ref !== "string" || !isValidStoredRef(ref)) return fail(he.common.error);
  const [c, b, a] = await Promise.all([
    db.query.courses.findFirst({ where: eq(courses.coverRef, ref), columns: { id: true } }),
    db.query.lessonBlocks.findFirst({ where: eq(lessonBlocks.fileUrl, ref), columns: { id: true } }),
    db.query.attachments.findFirst({ where: eq(attachments.blobUrl, ref), columns: { id: true } }),
  ]);
  if (c || b || a) return { ok: true };
  await deleteStoredFile(ref);
  return { ok: true };
}

export async function setCourseStatus(courseId: string, status: "draft" | "published"): Promise<ActionResult> {
  const admin = await requireAdmin();
  const p = z.object({ courseId: uuid, status: z.enum(["draft", "published"]) }).safeParse({ courseId, status });
  if (!p.success) return fail(he.common.error);
  await db.update(courses).set({ status }).where(eq(courses.id, courseId));
  await audit({ actorUserId: admin.id, action: "course.status", targetType: "course", targetId: courseId, meta: { status } });
  revalidatePath("/admin/courses");
  touch(courseId);
  return { ok: true };
}

/** Stored files (blocks + attachments) of the given lessons. Collect before deleting; rows cascade, files don't. */
async function lessonFileRefs(lessonIds: string[]) {
  if (!lessonIds.length) return [] as string[];
  const [files, blockFiles] = await Promise.all([
    db.select({ ref: attachments.blobUrl }).from(attachments).where(inArray(attachments.lessonId, lessonIds)),
    db.select({ ref: lessonBlocks.fileUrl }).from(lessonBlocks).where(inArray(lessonBlocks.lessonId, lessonIds)),
  ]);
  return [...files, ...blockFiles].map((f) => f.ref).filter((r): r is string => !!r);
}

async function deleteFiles(refs: (string | null | undefined)[]) {
  await Promise.all(refs.map((r) => deleteStoredFile(r)));
}

/**
 * Deletes a course with its chapters, lessons, blocks, attachments and stored files.
 * If students are (or were) enrolled, their enrollments and progress go too, so the caller must
 * confirm that explicitly (`confirmStudents`).
 */
export async function deleteCourse(courseId: string, opts: { confirmStudents?: boolean } = {}): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!uuid.safeParse(courseId).success) return fail(he.common.error);
  const course = await db.query.courses.findFirst({ where: eq(courses.id, courseId), columns: { title: true, coverRef: true } });
  if (!course) return fail(he.admin.courses.deleteGone);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(enrollments).where(eq(enrollments.courseId, courseId));
  if (n > 0 && opts.confirmStudents !== true) return fail(he.admin.courses.deleteNeedsConfirm(n));
  const lessonIds = (
    await db.select({ id: lessons.id }).from(lessons).innerJoin(modules, eq(modules.id, lessons.moduleId)).where(eq(modules.courseId, courseId))
  ).map((l) => l.id);
  const refs = [course.coverRef, ...(await lessonFileRefs(lessonIds))];
  await db.delete(courses).where(eq(courses.id, courseId));
  await deleteFiles(refs);
  await audit({ actorUserId: admin.id, action: "course.delete", targetType: "course", targetId: courseId, meta: { title: course.title, enrollments: n } });
  revalidatePath("/admin/courses");
  revalidatePath("/admin");
  return { ok: true };
}

/* ───────────────────────── chapters & lessons ───────────────────────── */

export async function addModule(courseId: string, moduleTitle: string): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdmin();
  const p = z.object({ courseId: uuid, title }).safeParse({ courseId, title: moduleTitle });
  if (!p.success) return fail(he.common.error);
  const [{ pos }] = await db.select({ pos: max(modules.position) }).from(modules).where(eq(modules.courseId, courseId));
  const [m] = await db.insert(modules).values({ courseId, title: p.data.title, position: (pos ?? -1) + 1 }).returning();
  await audit({ actorUserId: admin.id, action: "module.create", targetType: "module", targetId: m.id });
  touch(courseId);
  return { ok: true, data: { id: m.id } };
}

export async function renameModule(moduleId: string, moduleTitle: string): Promise<ActionResult> {
  await requireAdmin();
  const p = z.object({ moduleId: uuid, title }).safeParse({ moduleId, title: moduleTitle });
  if (!p.success) return fail(he.common.error);
  await db.update(modules).set({ title: p.data.title }).where(eq(modules.id, moduleId));
  touch(await courseIdOfModule(moduleId));
  return { ok: true };
}

export async function deleteModule(moduleId: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!uuid.safeParse(moduleId).success) return fail(he.common.error);
  const courseId = await courseIdOfModule(moduleId);
  const lessonIds = (await db.select({ id: lessons.id }).from(lessons).where(eq(lessons.moduleId, moduleId))).map((l) => l.id);
  const refs = await lessonFileRefs(lessonIds);
  await db.delete(modules).where(eq(modules.id, moduleId));
  await deleteFiles(refs);
  await audit({ actorUserId: admin.id, action: "module.delete", targetType: "module", targetId: moduleId });
  touch(courseId);
  return { ok: true };
}

const lessonTypes = ["video", "audio", "pdf", "embed", "quiz", "text"] as const;

export async function addLesson(moduleId: string, lessonTitle: string, lessonType: (typeof lessonTypes)[number] = "video"): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdmin();
  const p = z.object({ moduleId: uuid, title, lessonType: z.enum(lessonTypes) }).safeParse({ moduleId, title: lessonTitle, lessonType });
  if (!p.success) return fail(he.common.error);
  const [{ pos }] = await db.select({ pos: max(lessons.position) }).from(lessons).where(eq(lessons.moduleId, moduleId));
  const [l] = await db.insert(lessons).values({ moduleId, title: p.data.title, lessonType: p.data.lessonType, position: (pos ?? -1) + 1 }).returning();
  // one starter block matching the lesson type (one Bunny video per lesson)
  const starter = p.data.lessonType === "quiz" ? "text" : p.data.lessonType;
  await db.insert(lessonBlocks).values({ lessonId: l.id, type: starter as "video" | "text" | "pdf" | "audio" | "embed", position: 0 });
  await audit({ actorUserId: admin.id, action: "lesson.create", targetType: "lesson", targetId: l.id });
  touch(await courseIdOfModule(moduleId));
  return { ok: true, data: { id: l.id } };
}

export async function renameLesson(lessonId: string, lessonTitle: string): Promise<ActionResult> {
  await requireAdmin();
  const p = z.object({ lessonId: uuid, title }).safeParse({ lessonId, title: lessonTitle });
  if (!p.success) return fail(he.common.error);
  await db.update(lessons).set({ title: p.data.title }).where(eq(lessons.id, lessonId));
  touch(await courseIdOfLesson(lessonId), lessonId);
  return { ok: true };
}

export async function setLessonPreview(lessonId: string, isPreview: boolean): Promise<ActionResult> {
  const admin = await requireAdmin();
  const p = z.object({ lessonId: uuid, isPreview: z.boolean() }).safeParse({ lessonId, isPreview });
  if (!p.success) return fail(he.common.error);
  await db.update(lessons).set({ isPreview }).where(eq(lessons.id, lessonId));
  await audit({ actorUserId: admin.id, action: "lesson.preview", targetType: "lesson", targetId: lessonId, meta: { isPreview } });
  touch(await courseIdOfLesson(lessonId), lessonId);
  return { ok: true };
}

export async function deleteLesson(lessonId: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!uuid.safeParse(lessonId).success) return fail(he.common.error);
  const courseId = await courseIdOfLesson(lessonId);
  const refs = await lessonFileRefs([lessonId]);
  await db.delete(lessons).where(eq(lessons.id, lessonId));
  await deleteFiles(refs);
  await audit({ actorUserId: admin.id, action: "lesson.delete", targetType: "lesson", targetId: lessonId });
  touch(courseId);
  return { ok: true };
}

const structureSchema = z.array(z.object({ id: uuid, lessonIds: z.array(uuid).max(1000) })).max(200);

/** Persists drag-and-drop order: chapter order + lesson order (lessons may move between chapters). */
export async function saveStructure(courseId: string, structure: { id: string; lessonIds: string[] }[]): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!uuid.safeParse(courseId).success) return fail(he.common.error);
  const p = structureSchema.safeParse(structure);
  if (!p.success) return fail(he.common.error);

  const courseModules = await db.select({ id: modules.id }).from(modules).where(eq(modules.courseId, courseId));
  const moduleIds = new Set(courseModules.map((m) => m.id));
  const courseLessons = moduleIds.size
    ? await db.select({ id: lessons.id }).from(lessons).where(inArray(lessons.moduleId, [...moduleIds]))
    : [];
  const lessonIds = new Set(courseLessons.map((l) => l.id));
  const sentLessons = p.data.flatMap((m) => m.lessonIds);
  // must be exactly this course's chapters & lessons (no foreign ids, no omissions)
  if (p.data.length !== moduleIds.size || p.data.some((m) => !moduleIds.has(m.id))) return fail(he.common.error);
  if (sentLessons.length !== lessonIds.size || new Set(sentLessons).size !== sentLessons.length || sentLessons.some((id) => !lessonIds.has(id))) {
    return fail(he.common.error);
  }

  await db.transaction(async (tx) => {
    for (const [mi, m] of p.data.entries()) {
      await tx.update(modules).set({ position: mi }).where(eq(modules.id, m.id));
      for (const [li, lessonId] of m.lessonIds.entries()) {
        await tx.update(lessons).set({ moduleId: m.id, position: li }).where(eq(lessons.id, lessonId));
      }
    }
  });
  await audit({ actorUserId: admin.id, action: "course.reorder", targetType: "course", targetId: courseId });
  touch(courseId);
  return { ok: true };
}

/* ───────────────────────── lesson editor ───────────────────────── */

const lessonSettings = z.object({
  title,
  lessonType: z.enum(lessonTypes),
  isPreview: z.boolean(),
  dripType: z.enum(["none", "days_after_join", "fixed_date"]),
  dripValue: z.string().trim().max(40).nullable(),
});

export async function updateLesson(lessonId: string, input: z.input<typeof lessonSettings>): Promise<ActionResult> {
  const admin = await requireAdmin();
  const p = lessonSettings.safeParse(input);
  if (!uuid.safeParse(lessonId).success || !p.success) return fail(he.common.error);
  if (p.data.dripType === "days_after_join" && !(Number(p.data.dripValue) > 0)) return fail("מספר ימים לא תקין");
  if (p.data.dripType === "fixed_date" && Number.isNaN(new Date(p.data.dripValue ?? "").getTime())) return fail("תאריך לא תקין");
  await db
    .update(lessons)
    .set({ ...p.data, dripValue: p.data.dripType === "none" ? null : p.data.dripValue })
    .where(eq(lessons.id, lessonId));
  await audit({ actorUserId: admin.id, action: "lesson.update", targetType: "lesson", targetId: lessonId });
  touch(await courseIdOfLesson(lessonId), lessonId);
  return { ok: true };
}

const blockTypes = ["video", "text", "pdf", "audio", "embed", "image"] as const;

export async function addBlock(lessonId: string, type: (typeof blockTypes)[number]): Promise<ActionResult<{ id: string }>> {
  await requireAdmin();
  const p = z.object({ lessonId: uuid, type: z.enum(blockTypes) }).safeParse({ lessonId, type });
  if (!p.success) return fail(he.common.error);
  const [{ pos }] = await db.select({ pos: max(lessonBlocks.position) }).from(lessonBlocks).where(eq(lessonBlocks.lessonId, lessonId));
  const [b] = await db.insert(lessonBlocks).values({ lessonId, type, position: (pos ?? -1) + 1 }).returning();
  touch(await courseIdOfLesson(lessonId), lessonId);
  return { ok: true, data: { id: b.id } };
}

const blockPatch = z
  .object({
    content: z.string().max(50000).nullable(),
    bunnyVideoId: z.string().trim().regex(BUNNY_GUID_RE).nullable(),
    fileUrl: z
      .string()
      .trim()
      .max(2000)
      .nullable()
      .refine((v) => v === null || isValidStoredRef(v) || /^https:\/\//.test(v), "url"),
    fileName: z.string().trim().max(300).nullable(),
    durationSeconds: z.number().int().min(0).max(86400).nullable(),
  })
  .partial();

export async function updateBlock(blockId: string, patch: z.input<typeof blockPatch>): Promise<ActionResult> {
  await requireAdmin();
  const p = blockPatch.safeParse(patch);
  if (!uuid.safeParse(blockId).success || !p.success) return fail(he.common.error);
  const block = await db.query.lessonBlocks.findFirst({ where: eq(lessonBlocks.id, blockId) });
  if (!block) return fail(he.common.error);
  // embed blocks may only point to https URLs; file blocks only to our private storage
  if (p.data.fileUrl && block.type === "embed" && !/^https:\/\//.test(p.data.fileUrl)) return fail(he.common.error);
  if (p.data.fileUrl && block.type !== "embed" && !isValidStoredRef(p.data.fileUrl)) return fail(he.common.error);
  const set: Partial<typeof lessonBlocks.$inferInsert> = { ...p.data };
  if (p.data.bunnyVideoId !== undefined && p.data.bunnyVideoId !== block.bunnyVideoId) {
    set.bunnyStatus = p.data.bunnyVideoId ? "processing" : null;
  }
  if (p.data.fileUrl !== undefined && block.fileUrl && block.fileUrl !== p.data.fileUrl && block.type !== "embed") {
    await deleteStoredFile(block.fileUrl);
  }
  await db.update(lessonBlocks).set(set).where(eq(lessonBlocks.id, blockId));
  if (p.data.bunnyVideoId) await refreshBunnyStatus(blockId).catch(() => null);
  touch(await courseIdOfLesson(block.lessonId), block.lessonId);
  return { ok: true };
}

export async function deleteBlock(blockId: string): Promise<ActionResult> {
  await requireAdmin();
  if (!uuid.safeParse(blockId).success) return fail(he.common.error);
  const block = await db.query.lessonBlocks.findFirst({ where: eq(lessonBlocks.id, blockId) });
  if (!block) return { ok: true };
  await db.delete(lessonBlocks).where(eq(lessonBlocks.id, blockId));
  if (block.type !== "embed") await deleteStoredFile(block.fileUrl);
  touch(await courseIdOfLesson(block.lessonId), block.lessonId);
  return { ok: true };
}

export async function reorderBlocks(lessonId: string, blockIds: string[]): Promise<ActionResult> {
  await requireAdmin();
  const p = z.object({ lessonId: uuid, blockIds: z.array(uuid).max(200) }).safeParse({ lessonId, blockIds });
  if (!p.success) return fail(he.common.error);
  const existing = await db.select({ id: lessonBlocks.id }).from(lessonBlocks).where(eq(lessonBlocks.lessonId, lessonId));
  const ids = new Set(existing.map((b) => b.id));
  if (blockIds.length !== ids.size || blockIds.some((id) => !ids.has(id))) return fail(he.common.error);
  await db.transaction(async (tx) => {
    for (const [i, id] of blockIds.entries()) await tx.update(lessonBlocks).set({ position: i }).where(eq(lessonBlocks.id, id));
  });
  touch(await courseIdOfLesson(lessonId), lessonId);
  return { ok: true };
}

/* ───────────────────────── attachments ───────────────────────── */

export async function addAttachment(lessonId: string, file: { ref: string; name: string; mime: string | null; size: number | null }): Promise<ActionResult> {
  const admin = await requireAdmin();
  const p = z
    .object({
      lessonId: uuid,
      ref: z.string().refine(isValidStoredRef),
      name: z.string().trim().min(1).max(300),
      mime: z.string().max(200).nullable(),
      size: z.number().int().min(0).nullable(),
    })
    .safeParse({ lessonId, ...file });
  if (!p.success) return fail(he.common.error);
  await db.insert(attachments).values({ lessonId, name: p.data.name, blobUrl: p.data.ref, mime: p.data.mime, sizeBytes: p.data.size });
  await audit({ actorUserId: admin.id, action: "attachment.add", targetType: "lesson", targetId: lessonId, meta: { name: p.data.name } });
  touch(await courseIdOfLesson(lessonId), lessonId);
  return { ok: true };
}

export async function deleteAttachment(attachmentId: string): Promise<ActionResult> {
  await requireAdmin();
  if (!uuid.safeParse(attachmentId).success) return fail(he.common.error);
  const a = await db.query.attachments.findFirst({ where: eq(attachments.id, attachmentId) });
  if (!a) return { ok: true };
  await db.delete(attachments).where(eq(attachments.id, attachmentId));
  await deleteStoredFile(a.blobUrl);
  touch(await courseIdOfLesson(a.lessonId), a.lessonId);
  return { ok: true };
}

/* ───────────────────────── Bunny Stream ───────────────────────── */

export type PickerVideo = { guid: string; title: string; length: number; status: "processing" | "ready" | "failed"; thumb: string | null };

export async function listBunnyVideos(search: string, collection?: string): Promise<ActionResult<{ items: PickerVideo[]; configured: boolean }>> {
  await requireAdmin();
  if (!bunnyConfigured()) return { ok: true, data: { items: [], configured: false } };
  const q = z.string().max(100).safeParse(search);
  try {
    const r = await listVideos({ search: q.success ? q.data : "", collection });
    return {
      ok: true,
      data: {
        configured: true,
        items: r.items.map((v) => ({ guid: v.guid, title: v.title, length: v.length, status: mapVideoStatus(v.status), thumb: thumbnailUrl(v) })),
      },
    };
  } catch (e) {
    return fail(`Bunny: ${(e as Error).message}`);
  }
}

export async function listBunnyCollections(): Promise<ActionResult<{ items: { guid: string; name: string; videoCount: number }[]; configured: boolean }>> {
  await requireAdmin();
  if (!bunnyConfigured()) return { ok: true, data: { items: [], configured: false } };
  try {
    return { ok: true, data: { configured: true, items: await listCollections() } };
  } catch (e) {
    return fail(`Bunny: ${(e as Error).message}`);
  }
}

/** Creates the Bunny video object server-side and returns a short-lived TUS signature. The API key never reaches the browser. */
export async function createBunnyUpload(blockId: string, videoTitle: string): Promise<ActionResult<{ videoId: string; libraryId: string; signature: string; expiration: number }>> {
  const admin = await requireAdmin();
  const p = z.object({ blockId: uuid, title }).safeParse({ blockId, title: videoTitle });
  if (!p.success) return fail(he.common.error);
  if (!bunnyConfigured()) return fail(he.admin.lesson.bunnyNotConfigured);
  const block = await db.query.lessonBlocks.findFirst({ where: eq(lessonBlocks.id, blockId) });
  if (!block || block.type !== "video") return fail(he.common.error);
  const { libraryId, apiKey } = env.bunny();
  const video = await createVideo(p.data.title);
  const expiration = Math.floor(Date.now() / 1000) + 60 * 60 * 6;
  await db.update(lessonBlocks).set({ bunnyVideoId: video.guid, bunnyStatus: "processing" }).where(eq(lessonBlocks.id, blockId));
  await audit({ actorUserId: admin.id, action: "bunny.upload_created", targetType: "block", targetId: blockId, meta: { videoId: video.guid } });
  return { ok: true, data: { videoId: video.guid, libraryId, signature: tusSignature(libraryId, apiKey, expiration, video.guid), expiration } };
}

export async function refreshBunnyStatus(blockId: string): Promise<ActionResult<{ status: string }>> {
  await requireAdmin();
  if (!uuid.safeParse(blockId).success) return fail(he.common.error);
  const block = await db.query.lessonBlocks.findFirst({ where: eq(lessonBlocks.id, blockId) });
  if (!block?.bunnyVideoId) return fail(he.common.error);
  if (!bunnyConfigured()) return { ok: true, data: { status: block.bunnyStatus ?? "processing" } };
  try {
    const v = await getVideo(block.bunnyVideoId);
    const status = mapVideoStatus(v.status);
    await db
      .update(lessonBlocks)
      .set({ bunnyStatus: status, durationSeconds: v.length || block.durationSeconds })
      .where(eq(lessonBlocks.id, blockId));
    touch(await courseIdOfLesson(block.lessonId), block.lessonId);
    return { ok: true, data: { status } };
  } catch (e) {
    return fail(`Bunny: ${(e as Error).message}`);
  }
}

/** Bulk import: one lesson per video of a Bunny collection, ordered by title, into a new chapter. */
export async function importBunnyCollection(courseId: string, collectionId: string, chapterTitle: string): Promise<ActionResult<{ count: number }>> {
  const admin = await requireAdmin();
  const p = z.object({ courseId: uuid, collectionId: z.string().regex(BUNNY_GUID_RE), title }).safeParse({ courseId, collectionId, title: chapterTitle });
  if (!p.success) return fail(he.common.error);
  if (!bunnyConfigured()) return fail(he.admin.lesson.bunnyNotConfigured);
  const all: Awaited<ReturnType<typeof listVideos>>["items"] = [];
  for (let page = 1; page <= 20; page++) {
    const r = await listVideos({ collection: collectionId, page, perPage: 100 });
    all.push(...r.items);
    if (all.length >= r.totalItems || r.items.length === 0) break;
  }
  all.sort((a, b) => a.title.localeCompare(b.title, "he", { numeric: true }));
  const [{ pos }] = await db.select({ pos: max(modules.position) }).from(modules).where(eq(modules.courseId, courseId));
  await db.transaction(async (tx) => {
    const [m] = await tx.insert(modules).values({ courseId, title: p.data.title, position: (pos ?? -1) + 1 }).returning();
    for (const [i, v] of all.entries()) {
      const [l] = await tx
        .insert(lessons)
        .values({ moduleId: m.id, title: v.title.replace(/\.(mp4|mov|mkv|webm)$/i, ""), position: i, lessonType: "video" })
        .returning();
      await tx.insert(lessonBlocks).values({ lessonId: l.id, type: "video", position: 0, bunnyVideoId: v.guid, bunnyStatus: mapVideoStatus(v.status), durationSeconds: v.length || null });
    }
  });
  await audit({ actorUserId: admin.id, action: "bunny.import_collection", targetType: "course", targetId: courseId, meta: { collectionId, count: all.length } });
  touch(courseId);
  return { ok: true, data: { count: all.length } };
}

/* ───────────────────────── email template ───────────────────────── */

const templateSchema = z.object({ subject: z.string().trim().min(3).max(200), body: z.string().trim().min(10).max(10000) });

export async function saveEmailTemplate(courseId: string | null, input: { subject: string; body: string }): Promise<ActionResult> {
  const admin = await requireAdmin();
  const p = templateSchema.safeParse(input);
  if (!p.success || (courseId !== null && !uuid.safeParse(courseId).success)) return fail(he.common.error);
  if (!p.data.body.includes("{{קישור}}")) return fail("התבנית חייבת לכלול שורה עם {{קישור}}");
  const existing = await db.query.emailTemplates.findFirst({
    where: courseId ? and(eq(emailTemplates.courseId, courseId), eq(emailTemplates.key, "access")) : and(sql`${emailTemplates.courseId} is null`, eq(emailTemplates.key, "access")),
  });
  if (existing) await db.update(emailTemplates).set(p.data).where(eq(emailTemplates.id, existing.id));
  else await db.insert(emailTemplates).values({ courseId, key: "access", ...p.data });
  await audit({ actorUserId: admin.id, action: "email_template.save", targetType: "course", targetId: courseId ?? "global" });
  if (courseId) touch(courseId);
  revalidatePath("/admin/settings");
  return { ok: true };
}

export async function resetEmailTemplate(courseId: string): Promise<ActionResult> {
  await requireAdmin();
  if (!uuid.safeParse(courseId).success) return fail(he.common.error);
  await db.delete(emailTemplates).where(and(eq(emailTemplates.courseId, courseId), eq(emailTemplates.key, "access")));
  touch(courseId);
  return { ok: true };
}

/** Sends the access email (with a fake temp password) to the logged-in admin. */
export async function sendTestAccessEmail(courseId: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!uuid.safeParse(courseId).success) return fail(he.common.error);
  const { sendAccessEmail } = await import("@/lib/email/send");
  const r = await sendAccessEmail({ userId: admin.id, courseId, tempPassword: "Test-Pass-1234", to: admin.email });
  return r.ok ? { ok: true } : fail(r.error ?? he.admin.students.emailFailed);
}

/* ───────────────────────── product mappings (used by purchases screen too) ───────────────────────── */

export async function listCourseOptions() {
  await requireAdmin();
  return db.select({ id: courses.id, title: courses.title, slug: courses.slug }).from(courses).orderBy(asc(courses.position), asc(courses.title));
}

export async function addProductMapping(input: { provider: string; externalProductId: string; courseId: string }): Promise<ActionResult> {
  const admin = await requireAdmin();
  const p = z
    .object({
      provider: z.string().trim().toLowerCase().min(2).max(40).regex(/^[a-z0-9_-]+$/),
      externalProductId: z.string().trim().min(1).max(200),
      courseId: uuid,
    })
    .safeParse(input);
  if (!p.success) return fail(he.common.error);
  await db
    .insert(productMappings)
    .values(p.data)
    .onConflictDoUpdate({ target: [productMappings.provider, productMappings.externalProductId], set: { courseId: p.data.courseId } });
  await audit({ actorUserId: admin.id, action: "mapping.upsert", targetType: "course", targetId: p.data.courseId, meta: p.data });
  revalidatePath("/admin/purchases");
  return { ok: true };
}

export async function deleteProductMapping(id: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!uuid.safeParse(id).success) return fail(he.common.error);
  await db.delete(productMappings).where(eq(productMappings.id, id));
  await audit({ actorUserId: admin.id, action: "mapping.delete", targetType: "mapping", targetId: id });
  revalidatePath("/admin/purchases");
  return { ok: true };
}
