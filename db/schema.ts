import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/* ───────────────────────── helpers ───────────────────────── */

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/* ───────────────────────── enums ───────────────────────── */

export const userRole = pgEnum("user_role", ["admin", "student"]);
export const userStatus = pgEnum("user_status", ["active", "blocked"]);
export const courseStatus = pgEnum("course_status", ["draft", "published"]);
export const lessonType = pgEnum("lesson_type", ["video", "audio", "pdf", "embed", "quiz", "text"]);
export const dripType = pgEnum("drip_type", ["none", "days_after_join", "fixed_date"]);
export const blockType = pgEnum("block_type", ["video", "text", "pdf", "audio", "embed", "image"]);
export const enrollmentStatus = pgEnum("enrollment_status", ["active", "removed", "blocked", "interested"]);
export const enrollmentSource = pgEnum("enrollment_source", ["webhook", "zapier", "manual", "import"]);
export const webhookEventType = pgEnum("webhook_event_type", ["purchase", "refund", "manual"]);
export const webhookStatus = pgEnum("webhook_status", ["received", "processed", "duplicate", "failed", "ignored"]);
export const emailStatus = pgEnum("email_status", ["queued", "sent", "failed", "skipped"]);

/* ─────────────────── Better Auth core tables ───────────────────
 * Property names (camelCase) are what Better Auth's drizzle adapter uses;
 * column names are snake_case in Postgres. */

export const users = pgTable(
  "users",
  {
    id: id(),
    name: text("name").notNull().default(""),
    /** always stored lowercase (CHECK below) */
    email: text("email").notNull(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    phone: text("phone"),
    role: userRole("role").notNull().default("student"),
    status: userStatus("status").notNull().default("active"),
    mustChangePassword: boolean("must_change_password").notNull().default(false),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("users_email_uq").on(t.email),
    check("users_email_lowercase", sql`${t.email} = lower(${t.email})`),
  ],
);

export const sessions = pgTable(
  "session",
  {
    id: id(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** random id from the httpOnly device cookie (see lib/devices.ts) */
    deviceId: text("device_id"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("session_token_uq").on(t.token), index("session_user_idx").on(t.userId)],
);

export const accounts = pgTable(
  "account",
  {
    id: id(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verifications = pgTable(
  "verification",
  {
    id: id(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

/** Used by Better Auth (storage: "database") and by lib/rate-limit.ts */
export const rateLimits = pgTable(
  "rate_limit",
  {
    id: id(),
    key: text("key").notNull(),
    count: integer("count").notNull(),
    lastRequest: bigint("last_request", { mode: "number" }).notNull(),
  },
  (t) => [uniqueIndex("rate_limit_key_uq").on(t.key)],
);

/* ───────────────────────── content ───────────────────────── */

export const courses = pgTable(
  "courses",
  {
    id: id(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    subtitle: text("subtitle"),
    /** light markdown, rendered safely by lib/rich-text.ts */
    description: text("description"),
    coverUrl: text("cover_url"),
    /** Private storage ref of an uploaded cover (served via /api/files/cover/:courseId). */
    coverRef: text("cover_ref"),
    status: courseStatus("status").notNull().default("draft"),
    accessDurationDays: integer("access_duration_days"),
    defaultDeviceLimit: integer("default_device_limit").notNull().default(3),
    defaultIpLimit: integer("default_ip_limit").notNull().default(5),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("courses_slug_uq").on(t.slug)],
);

export const modules = pgTable(
  "modules",
  {
    id: id(),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("modules_course_idx").on(t.courseId, t.position)],
);

export const lessons = pgTable(
  "lessons",
  {
    id: id(),
    moduleId: uuid("module_id")
      .notNull()
      .references(() => modules.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    position: integer("position").notNull().default(0),
    lessonType: lessonType("lesson_type").notNull().default("video"),
    isPreview: boolean("is_preview").notNull().default(false),
    dripType: dripType("drip_type").notNull().default("none"),
    dripValue: text("drip_value"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("lessons_module_idx").on(t.moduleId, t.position)],
);

export const lessonBlocks = pgTable(
  "lesson_blocks",
  {
    id: id(),
    lessonId: uuid("lesson_id")
      .notNull()
      .references(() => lessons.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    type: blockType("type").notNull(),
    bunnyVideoId: text("bunny_video_id"),
    /** processing | ready | failed (from Bunny webhook or polling) */
    bunnyStatus: text("bunny_status"),
    /** Blob URL/pathname for pdf/audio/image, or external URL for embed */
    fileUrl: text("file_url"),
    fileName: text("file_name"),
    content: text("content"),
    durationSeconds: integer("duration_seconds"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("lesson_blocks_lesson_idx").on(t.lessonId, t.position)],
);

export const attachments = pgTable(
  "attachments",
  {
    id: id(),
    lessonId: uuid("lesson_id")
      .notNull()
      .references(() => lessons.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    blobUrl: text("blob_url").notNull(),
    mime: text("mime"),
    sizeBytes: integer("size_bytes"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("attachments_lesson_idx").on(t.lessonId)],
);

/* ───────────────────────── access ───────────────────────── */

export const enrollments = pgTable(
  "enrollments",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    status: enrollmentStatus("status").notNull().default("active"),
    source: enrollmentSource("source").notNull().default("manual"),
    /** original join date — never changes */
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("enrollments_user_course_uq").on(t.userId, t.courseId),
    index("enrollments_course_idx").on(t.courseId),
  ],
);

export const productMappings = pgTable(
  "product_mappings",
  {
    id: id(),
    provider: text("provider").notNull(),
    externalProductId: text("external_product_id").notNull(),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("product_mappings_provider_product_uq").on(t.provider, t.externalProductId)],
);

export const webhookEvents = pgTable(
  "webhook_events",
  {
    id: id(),
    provider: text("provider").notNull(),
    eventType: webhookEventType("event_type").notNull(),
    externalId: text("external_id"),
    idempotencyKey: text("idempotency_key").notNull(),
    email: text("email"),
    externalProductId: text("external_product_id"),
    courseId: uuid("course_id").references(() => courses.id, { onDelete: "set null" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    status: webhookStatus("status").notNull().default("received"),
    error: text("error"),
    attempts: integer("attempts").notNull().default(1),
    /** Provider payload as received, minus card data / tokens / keys (kept to adjust parsers after a test purchase). */
    rawPayload: jsonb("raw_payload").$type<Record<string, unknown>>(),
    /** Tax invoice-receipt issued in Morning for this purchase: null | issuing | issued | failed | skipped. */
    invoiceStatus: text("invoice_status"),
    invoiceDocId: text("invoice_doc_id"),
    invoiceDocNumber: text("invoice_doc_number"),
    invoiceUrl: text("invoice_url"),
    invoiceError: text("invoice_error"),
    invoiceAttempts: integer("invoice_attempts").notNull().default(0),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("webhook_events_idempotency_uq").on(t.idempotencyKey),
    index("webhook_events_created_idx").on(t.createdAt),
  ],
);

export const lessonProgress = pgTable(
  "lesson_progress",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lessonId: uuid("lesson_id")
      .notNull()
      .references(() => lessons.id, { onDelete: "cascade" }),
    watchedPercent: integer("watched_percent").notNull().default(0),
    lastPositionSeconds: integer("last_position_seconds").notNull().default(0),
    completed: boolean("completed").notNull().default(false),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    lastViewedAt: timestamp("last_viewed_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("lesson_progress_user_lesson_uq").on(t.userId, t.lessonId),
    index("lesson_progress_lesson_idx").on(t.lessonId),
    check("lesson_progress_percent_range", sql`${t.watchedPercent} between 0 and 100`),
  ],
);

/* ─────────────────────── anti-sharing ─────────────────────── */

export const devices = pgTable(
  "devices",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    deviceId: text("device_id").notNull(),
    label: text("label"),
    firstSeen: timestamp("first_seen", { withTimezone: true }).notNull().defaultNow(),
    lastSeen: timestamp("last_seen", { withTimezone: true }).notNull().defaultNow(),
    lastIp: text("last_ip"),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    /** device_limit | admin | user */
    revokedReason: text("revoked_reason"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("devices_user_device_uq").on(t.userId, t.deviceId),
    index("devices_device_idx").on(t.deviceId),
  ],
);

export const ipLog = pgTable(
  "ip_log",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ip: text("ip").notNull(),
    firstSeen: timestamp("first_seen", { withTimezone: true }).notNull().defaultNow(),
    lastSeen: timestamp("last_seen", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.ip] }), index("ip_log_last_seen_idx").on(t.userId, t.lastSeen)],
);

/* ───────────────────────── email & audit ───────────────────────── */

export const emailLog = pgTable(
  "email_log",
  {
    id: id(),
    to: text("to").notNull(),
    template: text("template").notNull(),
    subject: text("subject").notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    courseId: uuid("course_id").references(() => courses.id, { onDelete: "set null" }),
    providerMessageId: text("provider_message_id"),
    status: emailStatus("status").notNull().default("queued"),
    error: text("error"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("email_log_user_idx").on(t.userId), index("email_log_created_idx").on(t.createdAt)],
);

/** Per-course editable email templates (course_id null = global default). */
export const emailTemplates = pgTable(
  "email_templates",
  {
    id: id(),
    courseId: uuid("course_id").references(() => courses.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("email_templates_course_key_uq").on(t.courseId, t.key)],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    meta: jsonb("meta").$type<Record<string, unknown>>(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("audit_log_created_idx").on(t.createdAt), index("audit_log_target_idx").on(t.targetType, t.targetId)],
);

/** Global settings (device/ip defaults, magic-link TTL, alert email). */
export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<unknown>().notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export type User = typeof users.$inferSelect;
export type Course = typeof courses.$inferSelect;
export type Module = typeof modules.$inferSelect;
export type Lesson = typeof lessons.$inferSelect;
export type LessonBlock = typeof lessonBlocks.$inferSelect;
export type Attachment = typeof attachments.$inferSelect;
export type Enrollment = typeof enrollments.$inferSelect;
export type LessonProgress = typeof lessonProgress.$inferSelect;
export type Device = typeof devices.$inferSelect;
export type WebhookEvent = typeof webhookEvents.$inferSelect;
