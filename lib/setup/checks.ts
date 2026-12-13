import "server-only";
import { and, desc, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { attachments, courses, emailLog, lessonBlocks, lessons, modules, productMappings, users, webhookEvents } from "@/db/schema";
import type { IconName } from "@/components/ui/icon";
import { env, isPlaceholder } from "@/lib/env";
import { fmtDateTime } from "@/lib/format";
import { he } from "@/lib/i18n/he";
import { getSetting } from "@/lib/settings";
import { emailDomain, probeBunnyApi, probeBunnyToken, probeResend } from "./probes";

/**
 * Launch readiness: one list of everything the product needs to work end to end
 * (purchase → access → email → watching). Values of secrets are never read out, only whether they work.
 * `live: false` skips the calls to Bunny/Resend (used for the cheap dashboard banner).
 */

export type CheckStatus = "ok" | "warn" | "fail" | "manual";
export type Check = {
  id: string;
  status: CheckStatus;
  title: string;
  detail?: string;
  fix?: string;
  link?: { href: string; label: string };
  copy?: { label: string; value: string };
  action?: "refresh_videos";
  /** manual checks: ticked by the admin */
  done?: boolean;
};
export type CheckGroup = { id: string; icon: IconName; title: string; checks: Check[] };

const t = he.admin.setup;
const VERCEL_HOST = /\.vercel\.app$/i;

export const MANUAL_IDS = ["bunny_direct_play", "bunny_domains", "bunny_drm"] as const;
export type ManualId = (typeof MANUAL_IDS)[number];

export async function manualDone(): Promise<Set<string>> {
  const v = await getSetting("setup_manual");
  return new Set(String(v || "").split(",").filter((x) => (MANUAL_IDS as readonly string[]).includes(x)));
}

export async function runChecks(opts: { live: boolean; requestHost?: string | null }): Promise<CheckGroup[]> {
  const isProd = process.env.VERCEL_ENV === "production" || (env.isProd() && !!process.env.VERCEL);
  const [site, video, email, sales, content] = await Promise.all([
    siteChecks(opts.requestHost ?? null),
    videoChecks(opts.live),
    emailChecks(opts.live, isProd),
    salesChecks(),
    contentChecks(),
  ]);
  return [
    { id: "site", icon: "shield", title: t.groups.site, checks: site },
    { id: "sales", icon: "card", title: t.groups.sales, checks: sales },
    { id: "email", icon: "mail", title: t.groups.email, checks: email },
    { id: "video", icon: "video", title: t.groups.video, checks: video },
    { id: "files", icon: "paperclip", title: t.groups.files, checks: fileChecks(isProd) },
    { id: "content", icon: "book", title: t.groups.content, checks: content },
  ];
}

export function countStatuses(groups: CheckGroup[]) {
  const all = groups.flatMap((g) => g.checks);
  const eff = (c: Check): CheckStatus => (c.status === "manual" && c.done ? "ok" : c.status);
  return {
    total: all.length,
    ok: all.filter((c) => eff(c) === "ok").length,
    fail: all.filter((c) => eff(c) === "fail").length,
    warn: all.filter((c) => eff(c) === "warn").length,
    manual: all.filter((c) => eff(c) === "manual").length,
  };
}

/* ───────────────────────── site & auth ───────────────────────── */

async function siteChecks(requestHost: string | null): Promise<Check[]> {
  const out: Check[] = [];
  const raw = (process.env.NEXT_PUBLIC_APP_URL || "").trim();
  const appUrl = env.appUrl();
  let appHost = "";
  try {
    appHost = new URL(appUrl).host;
  } catch {
    /* handled below */
  }
  if (!raw || !appHost) {
    out.push({ id: "app_url", status: "fail", title: t.appUrlMissing, detail: t.appUrlMissingD, fix: t.vercelEnv("NEXT_PUBLIC_APP_URL") });
  } else if (!appUrl.startsWith("https://") && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(appUrl)) {
    out.push({ id: "app_url", status: "warn", title: t.appUrlHttp, fix: t.vercelEnv("NEXT_PUBLIC_APP_URL") });
  } else if (requestHost && requestHost !== appHost && !/^(localhost|127\.0\.0\.1)/.test(requestHost)) {
    out.push({ id: "app_url", status: "warn", title: t.appUrlOtherHost(appUrl, requestHost), detail: t.appUrlOtherHostD });
  } else {
    out.push({ id: "app_url", status: "ok", title: t.appUrlOk(appUrl) });
  }

  const authUrl = (process.env.BETTER_AUTH_URL || "").trim();
  if (authUrl) {
    let same = false;
    try {
      same = new URL(authUrl).origin === new URL(appUrl).origin;
    } catch {
      same = false;
    }
    if (!same) out.push({ id: "auth_url", status: "warn", title: t.authUrlDiff, detail: t.authUrlDiffD, fix: t.vercelEnv("BETTER_AUTH_URL") });
  }

  const secret = process.env.BETTER_AUTH_SECRET || "";
  out.push(
    secret.length >= 32 && !isPlaceholder(secret)
      ? { id: "auth_secret", status: "ok", title: t.authSecretOk }
      : { id: "auth_secret", status: "fail", title: t.authSecretMissing, fix: `${t.authSecretFix} ${t.vercelEnv("BETTER_AUTH_SECRET")}` },
  );

  const admins = await db.$count(users, eq(users.role, "admin"));
  out.push({ id: "admins", status: "ok", title: t.admins(admins) });

  if (appHost && VERCEL_HOST.test(appHost)) {
    out.push({ id: "domain", status: "warn", title: t.domainVercel, detail: t.domainVercelD, fix: t.domainVercelFix });
  } else if (appHost && !/^(localhost|127\.0\.0\.1)/.test(appHost)) {
    out.push({ id: "domain", status: "ok", title: t.domainOwn(appHost) });
  }
  return out;
}

/* ───────────────────────── video ───────────────────────── */

async function videoChecks(live: boolean): Promise<Check[]> {
  const out: Check[] = [];
  const b = env.bunny();
  const appUrl = env.appUrl();
  const apiSet = !isPlaceholder(b.libraryId) && !isPlaceholder(b.apiKey);

  // A video we already use is the best sample for the signing test.
  const [sample] = await db
    .select({ id: lessonBlocks.bunnyVideoId })
    .from(lessonBlocks)
    .where(and(eq(lessonBlocks.type, "video"), eq(lessonBlocks.bunnyStatus, "ready"), sql`${lessonBlocks.bunnyVideoId} is not null`))
    .limit(1);
  let sampleId = sample?.id ?? null;

  if (!apiSet) {
    out.push({ id: "bunny_api", status: "fail", title: t.bunnyMissing, detail: t.bunnyMissingD, fix: `${t.bunnyMissingFix} ${t.vercelEnv("BUNNY_STREAM_API_KEY")}` });
  } else if (live) {
    const r = await probeBunnyApi({ libraryId: b.libraryId, apiKey: b.apiKey });
    if (r.ok) {
      sampleId ??= r.sampleVideoId;
      out.push({ id: "bunny_api", status: "ok", title: t.bunnyOk(r.totalVideos) });
    } else if (r.reason === "auth") {
      out.push({ id: "bunny_api", status: "fail", title: t.bunnyAuth, detail: t.bunnyAuthD, fix: t.bunnyMissingFix });
    } else if (r.reason === "not_found") {
      out.push({ id: "bunny_api", status: "fail", title: t.bunnyNotFound, detail: t.bunnyAuthD, fix: t.bunnyMissingFix });
    } else {
      out.push({ id: "bunny_api", status: "warn", title: t.bunnyDown, detail: t.bunnyDownD });
    }
  }

  if (isPlaceholder(b.tokenKey)) {
    out.push({ id: "bunny_token", status: "fail", title: t.tokenMissing, detail: t.tokenMissingD, fix: `${t.tokenFix} ${t.vercelEnv("BUNNY_STREAM_TOKEN_AUTH_KEY")}` });
  } else if (live && !isPlaceholder(b.libraryId)) {
    if (!sampleId) {
      out.push({ id: "bunny_token", status: "warn", title: t.tokenNoVideo });
    } else {
      const r = await probeBunnyToken({ libraryId: b.libraryId, tokenKey: b.tokenKey, videoId: sampleId, referer: appUrl });
      if (r === "ok") out.push({ id: "bunny_token", status: "ok", title: t.tokenOk });
      else if (r === "token_auth_off") out.push({ id: "bunny_token", status: "fail", title: t.tokenOff, detail: t.tokenOffD, fix: t.tokenOffFix });
      else if (r === "bad_key") out.push({ id: "bunny_token", status: "fail", title: t.tokenBad, detail: t.tokenBadD, fix: t.tokenBadFix });
      else out.push({ id: "bunny_token", status: "warn", title: t.tokenUnknown, detail: t.tokenUnknownD });
    }
  }

  const hook = `${appUrl}/api/webhooks/bunny?secret=`;
  out.push(
    isPlaceholder(b.webhookSecret)
      ? { id: "bunny_hook", status: "warn", title: t.bunnyHookMissing, detail: t.bunnyHookMissingD, fix: t.bunnyHookFix, copy: { label: t.bunnyHookUrl, value: hook } }
      : { id: "bunny_hook", status: "ok", title: t.bunnyHookOk, copy: { label: t.bunnyHookUrl, value: hook } },
  );

  out.push(
    isPlaceholder(b.cdnHost)
      ? { id: "bunny_cdn", status: "warn", title: t.cdnMissing, detail: t.cdnMissingD, fix: `${t.cdnFix} ${t.vercelEnv("BUNNY_CDN_HOSTNAME")}` }
      : { id: "bunny_cdn", status: "ok", title: t.cdnOk },
  );

  const rows = await db
    .select({ status: lessonBlocks.bunnyStatus, n: sql<number>`count(*)::int` })
    .from(lessonBlocks)
    .where(and(eq(lessonBlocks.type, "video"), sql`${lessonBlocks.bunnyVideoId} is not null`))
    .groupBy(lessonBlocks.bunnyStatus);
  const by = (s: string) => rows.find((r) => r.status === s)?.n ?? 0;
  const pending = by("processing") + (rows.find((r) => r.status === null)?.n ?? 0);
  const failed = by("failed");
  const total = rows.reduce((a, r) => a + r.n, 0);
  if (pending || failed) {
    out.push({ id: "videos", status: failed ? "fail" : "warn", title: t.videosPending(pending, failed), detail: t.videosPendingD, action: apiSet ? "refresh_videos" : undefined });
  } else if (total) {
    out.push({ id: "videos", status: "ok", title: t.videosOk(total) });
  }

  const done = await manualDone();
  let host = "";
  try {
    host = new URL(appUrl).host;
  } catch {
    host = appUrl;
  }
  out.push(
    { id: "bunny_direct_play", status: "manual", title: t.manualDirectPlay, detail: t.manualDirectPlayD, done: done.has("bunny_direct_play") },
    { id: "bunny_domains", status: "manual", title: t.manualDomains, detail: t.manualDomainsD(host), done: done.has("bunny_domains") },
    { id: "bunny_drm", status: "manual", title: t.manualDrm, detail: t.manualDrmD, done: done.has("bunny_drm") },
  );
  return out;
}

/* ───────────────────────── email ───────────────────────── */

async function emailChecks(live: boolean, isProd: boolean): Promise<Check[]> {
  const out: Check[] = [];
  const transport = env.emailTransport();
  const key = process.env.RESEND_API_KEY || "";
  const from = (process.env.EMAIL_FROM || "").trim();
  const settingsLink = { href: "/admin/settings?tab=email", label: t.sendTest };

  if (transport === "file") {
    out.push(
      isProd
        ? { id: "transport", status: "fail", title: t.transportFile, detail: t.transportFileD, fix: `${t.transportFileFix} ${t.vercelEnv("RESEND_API_KEY")}` }
        : { id: "transport", status: "warn", title: t.transportFileDev },
    );
  }

  const domain = from ? emailDomain(from) : null;
  if (!from || !domain || /example\.(com|org|net)$/i.test(domain)) {
    out.push({ id: "email_from", status: "fail", title: t.fromMissing, detail: t.fromMissingD, fix: `${t.fromFix} ${t.vercelEnv("EMAIL_FROM")}` });
  } else {
    out.push({ id: "email_from", status: "ok", title: t.fromOk(from) });
  }

  if (live && transport === "resend" && !isPlaceholder(key)) {
    const r = await probeResend({ apiKey: key, fromDomain: domain ?? "" });
    switch (r.state) {
      case "verified":
        out.push({ id: "resend", status: "ok", title: t.resendVerified(r.domain) });
        break;
      case "restricted_key":
        out.push({ id: "resend", status: "ok", title: t.resendRestricted, detail: t.resendRestrictedD });
        break;
      case "bad_key":
        out.push({ id: "resend", status: "fail", title: t.resendBad, detail: t.resendBadD, fix: t.resendBadFix });
        break;
      case "domain_missing":
        out.push({ id: "resend", status: "fail", title: t.resendMissingDomain(r.domain), detail: t.resendDomainD, fix: t.resendDomainFix });
        break;
      case "domain_pending":
        out.push({ id: "resend", status: "fail", title: t.resendPending(r.domain, r.status), detail: t.resendDomainD, fix: t.resendDomainFix });
        break;
      default:
        out.push({ id: "resend", status: "warn", title: t.resendUnknown });
    }
  }

  const [last] = await db
    .select({ status: emailLog.status, error: emailLog.error, createdAt: emailLog.createdAt })
    .from(emailLog)
    .where(ne(emailLog.status, "queued"))
    .orderBy(desc(emailLog.createdAt))
    .limit(1);
  if (!last) {
    out.push({ id: "last_email", status: "manual", title: t.lastEmailNone, detail: t.lastEmailNoneD, link: settingsLink });
  } else if (last.status === "failed") {
    out.push({ id: "last_email", status: "fail", title: t.lastEmailFailed(fmtDateTime(last.createdAt)), detail: last.error ?? undefined, link: settingsLink });
  } else if (last.status === "sent") {
    out.push({ id: "last_email", status: "ok", title: t.lastEmailOk(fmtDateTime(last.createdAt)) });
  }
  return out;
}

/* ───────────────────────── files ───────────────────────── */

function fileChecks(isProd: boolean): Check[] {
  if (!isPlaceholder(env.blobToken())) return [{ id: "blob", status: "ok", title: t.blobOk }];
  return [
    isProd
      ? { id: "blob", status: "fail", title: t.blobMissing, detail: t.blobMissingD, fix: t.blobFix }
      : { id: "blob", status: "warn", title: t.blobDev },
  ];
}

/* ───────────────────────── sales ───────────────────────── */

async function salesChecks(): Promise<Check[]> {
  const out: Check[] = [];
  const secret = env.webhookSecret();
  const url = `${env.appUrl()}/api/webhooks/purchase`;
  if (isPlaceholder(secret)) {
    out.push({ id: "webhook_secret", status: "fail", title: t.secretMissing, detail: t.secretMissingD, fix: `${t.secretFix} ${t.vercelEnv("PURCHASE_WEBHOOK_SECRET")}`, copy: { label: t.webhookUrl, value: url } });
  } else if (secret.length < 24) {
    out.push({ id: "webhook_secret", status: "warn", title: t.secretWeak, detail: t.secretWeakD, copy: { label: t.webhookUrl, value: url } });
  } else {
    out.push({ id: "webhook_secret", status: "ok", title: t.secretOk, copy: { label: t.webhookUrl, value: url } });
  }

  const published = await db.select({ id: courses.id, title: courses.title }).from(courses).where(eq(courses.status, "published")).orderBy(courses.position, courses.createdAt);
  const mapped = new Set(
    published.length
      ? (await db.selectDistinct({ courseId: productMappings.courseId }).from(productMappings).where(inArray(productMappings.courseId, published.map((c) => c.id)))).map((r) => r.courseId)
      : [],
  );
  const unmapped = published.filter((c) => !mapped.has(c.id));
  for (const c of unmapped) {
    out.push({ id: `mapping_${c.id}`, status: "fail", title: t.mappingMissing(c.title), detail: t.mappingMissingD, fix: t.mappingFix, link: { href: "/admin/purchases?tab=mappings", label: t.goPurchases } });
  }
  if (published.length && !unmapped.length) out.push({ id: "mappings", status: "ok", title: t.mappingOk(published.length) });

  const [last] = await db
    .select({ status: webhookEvents.status, createdAt: webhookEvents.createdAt })
    .from(webhookEvents)
    .where(and(eq(webhookEvents.eventType, "purchase"), ne(webhookEvents.provider, "manual")))
    .orderBy(desc(webhookEvents.createdAt))
    .limit(1);
  const zapierLink = { href: "/admin/purchases?tab=setup", label: t.goZapier };
  if (!last) {
    out.push({ id: "zap", status: "warn", title: t.zapNone, detail: t.zapNoneD, fix: t.zapFix, link: zapierLink });
  } else if (last.status === "failed") {
    out.push({ id: "zap", status: "fail", title: t.zapLastFailed(fmtDateTime(last.createdAt)), link: { href: "/admin/purchases?tab=log&status=failed", label: t.failedEventsCta } });
  } else {
    out.push({ id: "zap", status: "ok", title: t.zapOk(fmtDateTime(last.createdAt)) });
  }

  // Failed purchases with no later successful event for the same buyer + product.
  const monthAgo = new Date(Date.now() - 30 * 24 * 3600 * 1000);
  const [{ n: failed }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(webhookEvents)
    .where(
      and(
        eq(webhookEvents.status, "failed"),
        gt(webhookEvents.createdAt, monthAgo),
        // explicit table names: drizzle leaves single-table columns unqualified, which would bind to w2
        sql`not exists (select 1 from webhook_events w2 where w2.email = webhook_events.email and w2.external_product_id is not distinct from webhook_events.external_product_id and w2.status = 'processed' and w2.created_at > webhook_events.created_at)`,
      ),
    );
  if (failed > 0) {
    out.push({ id: "failed_events", status: "fail", title: t.failedEvents(failed), detail: t.failedEventsD, link: { href: "/admin/purchases?tab=log&status=failed", label: t.failedEventsCta } });
  }

  const alert = String((await getSetting("alert_email")) || "");
  out.push(
    alert
      ? { id: "alert_email", status: "ok", title: t.alertEmailOk }
      : { id: "alert_email", status: "warn", title: t.alertEmailMissing, detail: t.alertEmailMissingD, link: { href: "/admin/settings", label: t.goSettings } },
  );
  return out;
}

/* ───────────────────────── content ───────────────────────── */

async function contentChecks(): Promise<Check[]> {
  const out: Check[] = [];
  const published = await db.select({ id: courses.id, title: courses.title }).from(courses).where(eq(courses.status, "published")).orderBy(courses.position, courses.createdAt);
  if (!published.length) {
    return [{ id: "published", status: "fail", title: t.noPublished, detail: t.noPublishedD, fix: t.noPublishedFix, link: { href: "/admin/courses", label: he.admin.nav.courses } }];
  }
  const ids = published.map((c) => c.id);
  const lessonRows = await db
    .select({ courseId: modules.courseId, lessonId: lessons.id })
    .from(lessons)
    .innerJoin(modules, eq(modules.id, lessons.moduleId))
    .where(inArray(modules.courseId, ids));
  const lessonIds = lessonRows.map((r) => r.lessonId);
  const withContent = new Set<string>();
  if (lessonIds.length) {
    const [b, a] = await Promise.all([
      db.selectDistinct({ id: lessonBlocks.lessonId }).from(lessonBlocks).where(inArray(lessonBlocks.lessonId, lessonIds)),
      db.selectDistinct({ id: attachments.lessonId }).from(attachments).where(inArray(attachments.lessonId, lessonIds)),
    ]);
    for (const r of [...b, ...a]) withContent.add(r.id);
  }
  const noVideo = await db
    .select({ courseId: modules.courseId, n: sql<number>`count(*)::int` })
    .from(lessonBlocks)
    .innerJoin(lessons, eq(lessons.id, lessonBlocks.lessonId))
    .innerJoin(modules, eq(modules.id, lessons.moduleId))
    .where(and(inArray(modules.courseId, ids), eq(lessonBlocks.type, "video"), isNull(lessonBlocks.bunnyVideoId)))
    .groupBy(modules.courseId);

  for (const c of published) {
    const link = { href: `/admin/courses/${c.id}`, label: t.openCourse };
    const ls = lessonRows.filter((r) => r.courseId === c.id);
    if (!ls.length) {
      out.push({ id: `course_${c.id}`, status: "fail", title: t.courseEmpty(c.title), link });
      continue;
    }
    const empty = ls.filter((r) => !withContent.has(r.lessonId)).length;
    const missing = noVideo.find((r) => r.courseId === c.id)?.n ?? 0;
    if (empty) out.push({ id: `empty_${c.id}`, status: "warn", title: t.lessonsEmpty(c.title, empty), detail: t.lessonsEmptyD, link });
    if (missing) out.push({ id: `novideo_${c.id}`, status: "warn", title: t.videoMissing(c.title, missing), detail: t.videoMissingD, link });
    if (!empty && !missing) out.push({ id: `course_${c.id}`, status: "ok", title: t.courseOk(c.title, ls.length) });
  }
  return out;
}

/** Blocks whose Bunny status is not "ready" (used by the refresh action). */
export async function pendingVideoBlockIds() {
  const rows = await db
    .select({ id: lessonBlocks.id })
    .from(lessonBlocks)
    .where(and(eq(lessonBlocks.type, "video"), sql`${lessonBlocks.bunnyVideoId} is not null`, sql`coalesce(${lessonBlocks.bunnyStatus}, '') <> 'ready'`));
  return rows.map((r) => r.id);
}
