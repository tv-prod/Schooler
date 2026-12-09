
# Build: TV Production digital-course platform ("TV Academy")

You are building an in-house digital-course platform for TV Production (tvprod.co.il). It should work and be structured like the Israeli platform **Schooler** (courses → chapters → lessons, student progress, automatic access after purchase, anti-sharing), and it must **look like our existing internal CRM, TV OS** (https://tvos-orpin.vercel.app, Next.js on Vercel, dark, cyan accent, Hebrew RTL). The students and admins are Hebrew speakers, so **the whole UI is Hebrew and RTL**.

Work in phases (section 12). At the end of each phase, stop, run the checks, and report what was done, what was tested and what is still open. Don't move on to the next phase without a working build.

## 1. Goals
1. Store our courses and build them as **course → chapter (פרק) → lesson (שיעור)**. A lesson can hold several **content blocks**, which is how we cover "תתי שיעורים" (sub-lessons).
2. Control **who can watch** each course.
3. Connect to **Zapier** (or directly to the payment provider) so that **a purchase automatically grants access and emails the buyer their login details**. Nobody without access should be able to watch.
4. Make it hard to share accounts: device/session limits, an IP log, and a watermark.
5. Protect the videos.

## 2. Stack (must deploy on Vercel)
- **Next.js (latest stable, App Router) + TypeScript**, React Server Components, Server Actions for admin mutations, Route Handlers for webhooks and APIs.
- **PostgreSQL via Neon (Vercel Marketplace)**. Use the pooled `DATABASE_URL` at runtime and the unpooled URL for migrations.
- **Drizzle ORM + drizzle-kit** migrations.
- **Better Auth**: email+password, the **magic link** plugin, DB-backed sessions (`listSessions` / `revokeSession`), and an admin role.
- **Resend + React Email** for transactional emails (Hebrew, RTL).
- **Bunny Stream** for video: signed embed URLs and TUS direct upload from the admin.
- **Vercel Blob** for attachments (PDF, worksheets), served only through an authorized route or with short-lived URLs.
- Styling: plain CSS with CSS variables (design tokens in section 9), or Tailwind v4 `@theme` mapped to the same tokens. Don't add a heavy UI kit that changes the look.
- Validation with **zod** on every input: forms, webhooks, APIs.
- Tests: **Vitest** for unit tests (token signing, webhook idempotency, access rules) and **Playwright** for the core flows.

## 3. Roles
- **admin**: everything (Gal, Tal and the team).
- **student**: sees only the courses they are enrolled in, plus preview lessons.

## 4. Data model (Drizzle schema)
Use UUIDs (or cuid2), `created_at`/`updated_at` on every table, and soft status fields instead of hard deletes where noted.

- `users`: id, email (unique, stored lowercase), name, phone, role enum(`admin`,`student`), email_verified, status enum(`active`,`blocked`), last_login_at. Better Auth adds its own tables (session, account, verification), so use them and don't duplicate them.
- `courses`: id, slug (unique, English), title, subtitle, description (rich text), cover_url, status enum(`draft`,`published`), access_duration_days (nullable = unlimited), default_device_limit (default 3), default_ip_limit (default 5), position.
- `modules` (chapters / פרקים): id, course_id, title, position.
- `lessons` (שיעורים): id, module_id, title, position, lesson_type enum(`video`,`audio`,`pdf`,`embed`,`quiz`,`text`), is_preview bool, drip_type enum(`none`,`days_after_join`,`fixed_date`) (phase 2), drip_value.
- `lesson_blocks` (content blocks / תתי שיעורים): id, lesson_id, position, type enum(`video`,`text`,`pdf`,`audio`,`embed`,`image`), bunny_video_id nullable, file_url nullable, content jsonb/text (rich text), duration_seconds nullable.
- `attachments`: id, lesson_id, name, blob_url, mime, size_bytes.
- `enrollments`: id, user_id, course_id, status enum(`active`,`removed`,`blocked`,`interested`), source enum(`webhook`,`zapier`,`manual`,`import`), joined_at (original join date, never changes), starts_at, expires_at nullable, removed_at. **UNIQUE(user_id, course_id).**
- `webhook_events` (incoming): id, provider, event_type enum(`purchase`,`refund`,`manual`), external_id (transaction id), idempotency_key UNIQUE, email, payload jsonb, status enum(`received`,`processed`,`duplicate`,`failed`,`ignored`), error, processed_at.
- `product_mappings`: id, provider, external_product_id, course_id. Maps a payment-provider product to a course.
- `lesson_progress`: user_id, lesson_id, watched_percent (0–100), last_position_seconds, completed bool, completed_at, last_viewed_at. UNIQUE(user_id, lesson_id).
- `devices`: id, user_id, device_id (random id in an httpOnly cookie), label (parsed UA), first_seen, last_seen, last_ip, revoked_at.
- Sessions: use the Better Auth `session` table and add `device_id`.
- `ip_log`: user_id, ip, first_seen, last_seen.
- `email_log`: id, to, template, subject, provider_message_id, status, error, sent_at.
- `audit_log`: actor_user_id, action, target_type, target_id, meta jsonb, created_at.
- `quizzes`, `quiz_questions`, `quiz_attempts` (phase 2).

## 5. Student experience (Schooler structure, TV OS look)
1. **Login `/login`**: styled like the TV OS login page.
   - Centered 340px column on a dark background, TV logo on top, heading "כניסה".
   - Tabs or a toggle: "קישור כניסה למייל" (magic link) and "מייל וסיסמה".
   - "שכחתי סיסמה".
   - Quick-login links from the email (`/auth/magic?token=...`) log the student in and then **redirect to a clean URL without the token** (like Schooler's `signin_token`).
2. **"הקורסים שלי" `/my`**: course cards (TV OS card style) with cover, title and progress bar with %. Locked or expired courses show a status tag.
3. **Course learning screen `/learn/[courseSlug]/[lessonId]`**, laid out like Schooler:
   - **Right sidebar (RTL start side)**, 320px:
     - course title and overall progress bar with %;
     - search box for lessons and chapters;
     - collapsible chapter list, where each chapter shows its completion (e.g. "2/3");
     - under each chapter, the lessons, each with a content-type icon (video/audio/PDF/quiz/link), a completion check, a lock icon when locked (drip) and an eye icon for preview.
   - **Main area**: lesson title, content blocks in order (video 16:9, rich text, PDF viewer, audio, embed), attachments list to download, and bottom navigation "השיעור הקודם" / "השיעור הבא" plus a "סמן כהושלם" button.
   - **Mobile (<880px)**: the chapter sidebar becomes a drawer opened from a button in the top bar.
4. **Completion rules (like Schooler)**:
   - video or audio: 85% watched, tracked with the Bunny player events (`playerjs` postMessage: timeupdate);
   - PDF or embed: after 5 seconds on the page;
   - manual "סמן כהושלם";
   - a blocking quiz (phase 2) requires a passing grade.
5. Course expiry: if `expires_at` has passed, show "הגישה לקורס פגה" and don't serve content or sign video.

## 6. Admin area (TV OS shell)
Use the TV OS app shell: a right sidebar of 248px, a blurred top bar of 64px and content with max-width 1280px.
- **Sidebar items**: דשבורד · קורסים · תלמידים · רכישות ו-Webhooks · מכשירים וגישה · הגדרות.
- **Dashboard**: KPI tiles (students, active enrollments, purchases this month, average completion) and a recent-purchases table.
- **Courses**:
  - list of cards;
  - create/edit course (details, cover, status draft/published, access duration);
  - **course builder**: chapters and lessons with drag-and-drop ordering (`@dnd-kit`), lessons movable between chapters;
  - lesson editor: content blocks (add/reorder/delete), Bunny video upload (TUS, directly from the browser with a signed upload signature from the server), attachments, preview toggle;
  - "תצוגה כתלמיד" (preview as student).
- **Students**:
  - table with search and filters (course, status);
  - columns: name, email, phone, course, status tag, progress (e.g. "4/10" with an eye icon), joined, last seen;
  - actions: add manually (creates the user and enrollment and sends the access email), resend access email, send new magic link, reset password, remove/block, restore, change expiry, export CSV.
  - **Student progress side panel** (like Schooler's 2026 panel): a side drawer over the dimmed table.
    - Header: student and course, previous/next arrows, close.
    - Summary: join date, last login, progress ring with %.
    - Learning status by color: not started / active (progress in the last 7 days) / slowed (8–21 days) / stuck (>21 days) / completed.
    - Chapters as an accordion with per-lesson %.
- **Purchases & webhooks**:
  - log of incoming webhook events (time, provider, email, product → course, status, error);
  - "retry" for failed events;
  - product → course mapping screen;
  - the webhook URL and instructions for Zapier. **The secret itself is never displayed**; show only "מוגדר / לא מוגדר".
- **Devices & access**: per student, the list of devices and IPs, with "נתק מכשיר" and "נתק את כל המכשירים". Alerts when a student passes the IP limit.

## 7. Purchase → access → credentials email (core flow)
### 7.1 Incoming endpoint
`POST /api/webhooks/purchase`
- **Authentication**: header `X-Webhook-Secret: <PURCHASE_WEBHOOK_SECRET>`. Compare in constant time. Optionally also support HMAC-SHA256 signature `X-Signature` for providers that sign. On failure return 401 and log it.
- **Accept JSON** (Zapier "Webhooks by Zapier", custom request, POST). Also accept `application/x-www-form-urlencoded`.
- **Normalized payload** (map provider field names in `product_mappings` or with a small adapter per provider):
```json
{
  "event": "purchase",
  "transaction_id": "abc-123",
  "email": "buyer@example.com",
  "name": "ישראל ישראלי",
  "phone": "050-0000000",
  "product_id": "course-video-101",
  "amount": 490,
  "currency": "ILS"
}
```
- **Processing**:
  1. Validate with zod and normalize the email (trim + lowercase).
  2. **Idempotency**: key = `provider:transaction_id` (fallback: hash of email+product+day). If it was already processed, return `200 {status:"duplicate"}`.
  3. Resolve the course from `product_mappings`. If there is no mapping, mark the event `failed` with the error "unmapped product" and return 422, so it shows up in the admin for manual handling.
  4. Upsert the user by email. If the user is new, generate a strong random temporary password and set `must_change_password=true`. If the user exists, don't change their password.
  5. Upsert the enrollment to `active`: set `starts_at=now`, and `expires_at = now + access_duration_days` if the course has a limit. If the student was removed earlier, reactivate them.
  6. Send the **access email** via Resend and log it in `email_log`. If sending fails, keep the enrollment active, mark the email as failed and allow "resend" from the admin.
  7. Write to `audit_log` and return `200 {status:"processed", user_created:bool}`.
- Rate-limit the endpoint (e.g. 60 requests/minute per IP).

`POST /api/webhooks/refund`: same auth. Set the matching enrollment to `removed`, and the student immediately loses access to that course's content and video signing.

### 7.2 Access email (Hebrew, RTL, TV OS styling)
- Subject: `פרטי הגישה שלך לקורס {{קורס}} ✨`
- Body:
  - "היי {{שם}}, ברוכים הבאים לקורס {{קורס}}!"
  - A primary button, **"כניסה מהירה לקורס"**, linking to the personal magic link (single use, valid for 7 days; configurable).
  - "או היכנסו עם הפרטים הבאים:" **שם משתמש:** {{מייל}} · **סיסמה זמנית:** {{סיסמה}} (only for new users; existing users see "הסיסמה שלכם נשארה ללא שינוי").
  - A note about not sharing login details.
- Merge fields like Schooler: `{{קורס}} {{קישור}} {{מייל}} {{סיסמה}} {{שם}}`.
- The admin can edit the subject and body per course (store templates in the DB) and send a test email.
- Magic links are single-use and stored hashed. Better Auth's magic link plugin handles this.

### 7.3 Zapier setup (document in README)
- Trigger: TV Production sells through a **Green Invoice (חשבונית ירוקה / Morning) payment link, processed by Grow**. Primary trigger: Zapier's Green Invoice (Morning) app on a new paid document/payment (receipt / tax-invoice-receipt), mapping the buyer email, name, item/product name or catalog id, amount and document/transaction id into the normalized payload. Use `provider = "greeninvoice"` and map the Green Invoice item to a course in `product_mappings`. Secondary trigger: "New subscriber added to list" in the Responder (רב מסר) Zapier app.
- Action: **Webhooks by Zapier → POST** to `https://<domain>/api/webhooks/purchase`, with header `X-Webhook-Secret`, and the JSON fields above mapped from the trigger.

## 8. Access control and video protection
- **Every** content route and API checks on the server:
  1. a valid session;
  2. the user is not blocked;
  3. for the course: an `active` enrollment that hasn't expired, **or** the lesson is `is_preview` in a published course, **or** the user is an admin;
  4. (phase 2) drip: the lesson is open for this student.
- Never rely on hiding UI. Lesson content, attachments and signed video URLs are produced only after these checks.
- Draft courses are invisible to non-admins (404).

### 8.1 Bunny Stream
- Library settings (document in README for Gal):
  - turn **off** "Enable direct play";
  - **Allowed domains** = our domain only;
  - turn **on Embed view token authentication**;
  - turn **on MediaCage Basic DRM**.
- Server-side signing (`import "server-only"`):
  `token = SHA256_HEX(BUNNY_STREAM_TOKEN_AUTH_KEY + video_id + expires)`, where `expires` is Unix seconds.
  URL: `https://player.mediadelivery.net/embed/{libraryId}/{videoId}?token=...&expires=...`
  TTL: 2–4 hours. Sign on every lesson render, and only after the access checks.
- Admin upload: the server creates a Bunny video object and returns a TUS signature (`sha256(library_id + api_key + expiration + video_id)`), so the browser uploads directly to Bunny and the API key never reaches the client.
- Store the Bunny status (processing/ready) per block, using a webhook from Bunny or polling.

### 8.2 Anti-sharing
- **Device identity**: a random `device_id` in an httpOnly, secure, sameSite=lax cookie, valid for 1 year. Create a `devices` row on login.
- **Concurrent device limit** (default 3 per student, configurable per course or globally): when a new device logs in beyond the limit, **revoke the oldest active session** and record it. The revoked device sees "נותקת כי החשבון מחובר במכשיר אחר".
- **IP limit** (default 5 distinct IPs in 30 days): log to `ip_log`. When exceeded, **alert the admin** (flag in admin + optional email). Do not auto-block.
- **Dynamic watermark**: an overlay on the video player with the student's email and a short id, semi-transparent, moving to a new position every 20–40s, `pointer-events:none`.
- Right-click and download deterrents on the player are optional. Don't break accessibility.

## 9. Design spec: match TV OS
Copy the TV OS tokens exactly. Dark is the default. Support light mode through `data-theme="light"` on `<html>`, stored in localStorage, set before paint by an inline script to avoid a flash (same approach as TV OS).

```css
:root { /* dark (default) */
  --bg:#0c0e11; --side:#090b0d; --raise:#14171c; --raise-2:#1a1e25; --sunk:#0a0c0f;
  --line:#20252c; --line-2:#2e343d;
  --tx:#eceff3; --tx-2:#c5ccd6; --mut:#98a2af; --mut-2:#7c8795;
  --accent:#38c6f4; --accent-tx:#38c6f4; --on-accent:#06080a;
  --accent-wash:#38c6f417; --ok:#3ddc97; --ok-wash:#3ddc971c;
  --warn:#f5a524; --warn-wash:#f5a5241f; --err:#f26d6d; --err-wash:#f26d6d1f;
  --hover:#ffffff0a; --press:#ffffff12; --inv:#eef1f4; --on-inv:#0a0b0d;
  --r:9px; --r-card:14px; --side-w:248px;
  --shadow:0 1px 0 #ffffff06 inset, 0 1px 2px #00000059;
  --shadow-up:0 1px 0 #ffffff08 inset, 0 10px 28px #00000061;
  --shadow-pop:0 24px 60px #0000008c, 0 2px 8px #0006;
  --ease:cubic-bezier(.2,.7,.2,1);
  color-scheme:dark;
}
:root[data-theme=light] {
  --bg:#f3f4f7; --side:#fbfbfc; --raise:#fff; --raise-2:#f6f7f9; --sunk:#f4f5f8;
  --line:#e6e8ec; --line-2:#d3d8df;
  --tx:#0b1220; --tx-2:#283241; --mut:#556070; --mut-2:#6c7785;
  --accent:#38c6f4; --accent-tx:#0784b5; --on-accent:#06080a; --accent-wash:#0784b517;
  --ok:#0e9f63; --warn:#b86e00; --err:#c93c3c;
  --ok-wash:#0e9f631a; --warn-wash:#b86e001c; --err-wash:#c93c3c17;
  --hover:#0b12200a; --press:#0b122012; --inv:#0b1220; --on-inv:#fff;
  --shadow:0 1px 2px #1018280d, 0 0 0 1px #10182805;
  --shadow-up:0 8px 24px #10182817, 0 1px 2px #1018280d;
  --shadow-pop:0 24px 60px #10182838, 0 2px 8px #10182814;
  color-scheme:light;
}
```
- **Root element**: `<html lang="he" dir="rtl">`. Use CSS logical properties (`padding-inline`, `inset-inline-start`, `border-inline-end`) everywhere. Email addresses, phone numbers, URLs and code are `dir="ltr"`.
- **Fonts** (via `next/font/google`, with the Hebrew subset):
  - body: **Heebo**, 15px, line-height 1.55, letter-spacing -.003em;
  - headings, numbers and KPIs: **Rubik**. h1 is 26px, weight 600, letter-spacing -.02em. Numbers use `font-variant-numeric: tabular-nums`.
- **App shell**:
  - grid `var(--side-w) 1fr`;
  - **sidebar on the right**, background `--side`, padding 20px 14px 14px, `border-inline-end:1px solid var(--line)`;
  - TV logo mark at the top (46×28). Ask Gal for the logo file, or reuse `/logo-mark.png` from TV OS;
  - nav items 38px tall, radius 9px, color `--mut`, line icons (lucide) in `--mut-2`. Active item: background `--press`, weight 600, icon `--accent-tx`. Count badges are pills;
  - sidebar footer with a top border;
  - under 880px the sidebar is a fixed 260px drawer that slides in from the right.
- **Top bar**: 64px, sticky, `background: color-mix(in srgb, var(--bg) 82%, transparent)`, `backdrop-filter: saturate(1.4) blur(14px)`, bottom border `--line`, padding 0 36px. Holds search, theme toggle and user menu.
- **Page**: max-width 1280px, padding 32px 36px 96px. On mobile, 20px 14px 88px and h1 23px.
- **Cards**: background `--raise`, 1px border `--line`, radius `--r-card` (14px), shadow `--shadow`. Hover: border `--line-2`, shadow `--shadow-up`, `translateY(-1px)` (not on touch). Course cards: cover 16:9 on top, title, progress bar 4px (track `--line`, fill `--ok`, or `--accent` when in progress).
- **Buttons**: height 36px, radius 9px, font 14.5px, weight 500.
  - default: background `--raise-2`, border `--line-2`;
  - **primary**: background `--accent`, text `--on-accent`, weight 600, `box-shadow: inset 0 1px #ffffff47, 0 1px 2px #00000040`;
  - ghost: no background or border; danger: text `--err`;
  - sm: height 30px, radius 8px; block: full width;
  - `:active` → `translateY(1px)`.
- **Inputs**: background `--sunk`, border `--line-2`, radius 9px, min-height 38px, padding-inline 12px. Focus: border `--accent`, ring `0 0 0 3px var(--accent-wash)`. Placeholder `--mut-2`.
- **Tags/status pills**: radius 999px, 12.5px, padding 1px 9px. ok = ok-wash/ok, wait = accent-wash/accent-tx, err = err-wash/err.
  - Enrollment statuses: פעיל (ok), הוסר (neutral), חסום (err), מתעניין (accent).
- **Chips** (filters): pill, height 30px. Pressed: background `--tx`, text `--bg`.
- **Tabs**: bottom border. The selected tab has a 2px underline in `--tx`.
- **Tables**: `th` 13px `--mut`, weight 500, text-align start, bottom border. `td` padding 10px 12px, bottom border `--line`. Row hover `--hover`.
- **KPI tiles**: cards with a value in Rubik 30px weight 600.
- **Modal**: radius 8–14px, background `--raise`, border `--line-2`, rise animation .18s. Width min(520px, 100%).
- **Side drawer** (student progress): slides in over the dimmed table. Schooler opens it from the left; with the TV OS nav sidebar on the right, put this drawer on the left so the two never overlap. Width ~480px.
- **Toast**: inverted colors (`--inv`/`--on-inv`), bottom center, radius 9px.
- **Focus visible**: 2px outline `--accent`. Respect `prefers-reduced-motion`.
- **Learning screen specifics**:
  - the chapter sidebar uses the shell's sidebar styling (background `--side`);
  - the active lesson row gets background `--press` and a 3px accent bar on its inline-start edge;
  - progress bars are 4px with radius 4px;
  - the video sits in a 16:9 container with radius 14px and border `--line`.
- **Brand copy**: TV Production uses the emojis ✨ ⭐️ ⚡️ in copy only (emails, empty states, success messages), never as UI icons. Keep copy short and friendly in Hebrew.

## 10. Emails (Resend)
Templates (React Email, RTL, dark TV OS colors with a safe light fallback for email clients):
1. Access details after purchase (7.2).
2. Magic link login.
3. Password reset.
4. (Phase 2) new lesson opened (drip), course expiring soon.
- Sender: `EMAIL_FROM` env (e.g. `TV Production <courses@…>`), on a verified domain.
- Log every send in `email_log`.

## 11. Environment variables (set in Vercel; never commit)
```
DATABASE_URL, DATABASE_URL_UNPOOLED
BETTER_AUTH_SECRET, BETTER_AUTH_URL, NEXT_PUBLIC_APP_URL
RESEND_API_KEY, EMAIL_FROM
PURCHASE_WEBHOOK_SECRET
BUNNY_STREAM_LIBRARY_ID, BUNNY_STREAM_API_KEY, BUNNY_STREAM_TOKEN_AUTH_KEY
BLOB_READ_WRITE_TOKEN
ADMIN_EMAILS   # comma-separated; these users get role=admin on seed
```
Provide `.env.example` with empty values. Seed script: create admin users from `ADMIN_EMAILS` and one demo course (2 chapters, 4 lessons, sample blocks) for preview deployments.

## 12. Phased milestones and acceptance criteria

### Phase 0: Foundation
- Next.js + TS project, Drizzle schema + migrations, Neon connected, Better Auth installed, TV OS tokens + fonts + RTL shell (sidebar right, top bar), theme toggle.
- ✅ `npm run build` passes. ✅ Deployed to Vercel (preview). ✅ The shell visually matches TV OS: dark, cyan primary, Rubik/Heebo, cards with radius 14px, right sidebar. ✅ `<html lang="he" dir="rtl">`.

### Phase 1: Content management (admin)
- Course/chapter/lesson CRUD, drag-and-drop ordering, content blocks inside lessons, attachments to Blob, Bunny TUS upload, draft/published, preview-as-student.
- ✅ An admin can build a course with 2 chapters and 5 lessons, including a lesson with 3 blocks (video + text + PDF), and reorder everything by dragging. ✅ A non-admin gets 403/redirect on /admin.

### Phase 2: Student learning experience
- Login (magic link + password), "הקורסים שלי", learning screen with right chapter sidebar, progress tracking and completion rules, mobile drawer.
- ✅ An enrolled student sees only their courses. ✅ A non-enrolled logged-in user opening a lesson URL gets "אין לך גישה לקורס" and no video token is generated. ✅ Progress % updates after 85% of a video is watched and survives reload. ✅ Usable at 375px width.

### Phase 3: Purchase → access → email
- `/api/webhooks/purchase` and `/refund`, idempotency, product mapping, webhook log + retry, access email, admin manual enroll/resend.
- ✅ `curl -X POST` with the correct secret and a new email creates the user + active enrollment and sends one email with a working magic link and a temporary password. ✅ Sending the same `transaction_id` again returns `duplicate` and sends no second email. ✅ A wrong or missing secret returns 401. ✅ An unmapped product is logged as failed and appears in the admin. ✅ Refund removes access immediately. ✅ Magic-link token disappears from the URL after login.

### Phase 4: Protection
- Bunny signed embeds, device limit, IP log + alert, watermark, devices admin screen.
- ✅ A Bunny embed URL copied and opened after `expires` returns 403. ✅ The signing code is server-only (build fails if imported in a client component). ✅ A 4th device login revokes the oldest session. ✅ The watermark with the student's email is visible over the video and doesn't block controls.

### Phase 5: Hardening & launch
- Audit log, rate limiting, CSV export, error monitoring (Vercel logs/Sentry optional), accessibility pass (labels, focus, contrast), README in Hebrew: deploy steps, Zapier setup, Bunny settings, Resend domain.
- ✅ Playwright covers: purchase webhook → email → magic login → watch lesson → progress; admin builds course; device limit. ✅ Production domain connected (e.g. courses.tvprod.co.il, decided by Gal).

### Later (not in MVP)
- Drip scheduling, quizzes (multiple choice, blocking), outgoing webhooks to Zapier (student joined/removed, progress 25/50/75/100%), schools/academies grouping courses, coupons, certificates, community.

## 13. Non-functional requirements
- **Security**:
  - secrets only in env;
  - zod validation;
  - constant-time secret comparison;
  - CSRF protection (Better Auth defaults + sameSite cookies);
  - rate limits on login, magic-link requests and webhooks;
  - no password in logs;
  - attachments served only to authorized users.
- **Performance**: lesson page server-rendered, video iframe lazy, DB indexes on email, (user_id, course_id), (lesson_id), idempotency_key.
- **Hebrew**: all UI strings in Hebrew in one dictionary file (`lib/i18n/he.ts`) so they are easy to edit. Dates in Israeli format (Asia/Jerusalem).
- **Code quality**: strict TS, small components, server actions for mutations, clear folder structure (`app/(student)`, `app/(admin)`, `app/api`, `lib/`, `db/`).

## 14. Open decisions (use these defaults until Gal decides)
| Decision | Default |
|---|---|
| Video host | TV Production's EXISTING Bunny Stream account (library already in use for courses); connect via env vars BUNNY_STREAM_LIBRARY_ID, BUNNY_STREAM_API_KEY, BUNNY_TOKEN_AUTH_KEY, BUNNY_CDN_HOSTNAME; support picking existing videos from the library by video GUID. Content model confirmed by Gal: each course is already split into separate videos, ONE Bunny video per lesson (lesson count = video count). Lesson editor must let admin pick that lesson's Bunny video (search/list the library, or bulk-import a Bunny collection as a course: one lesson per video, ordered, titles from video names, editable) |
| Payment provider / event source | Green Invoice (Morning) payment link, cleared by Grow; event sent through Zapier to the generic purchase webhook (adapter-ready for other providers) |
| Video host | Bunny Stream |
| Domain | Vercel preview URL until decided (suggested: courses.tvprod.co.il) |
| Email sender | Resend on TV's domain |
| Theme | Dark default + light toggle |
| Login method | Magic link primary + email/password |
| "Sub-lessons" | Content blocks inside a lesson |
| Device / IP limits | 3 active devices / 5 IPs (alert only) |
