<div dir="rtl">

# TV Courses · פלטפורמת הקורסים של TV Production

פלטפורמת קורסים בעברית (RTL) בעיצוב TV OS: רכישה דרך חשבונית ירוקה → Zapier → גישה אוטומטית ומייל עם פרטי כניסה → צפייה מוגנת בווידאו של Bunny Stream → מעקב התקדמות.

האפיון המלא נמצא ב-[SPEC.md](./SPEC.md).

## מה יש כאן

| אזור | מה עושים בו |
| --- | --- |
| `/my` | האזור האישי של התלמיד: הקורסים שלו והתקדמות |
| `/learn/<course>` | מסך הלמידה: פרקים, שיעורים, וידאו חתום עם סימן מים, PDF, קבצים מצורפים, ✓ השלמה |
| `/admin` | דשבורד, קורסים (בונה עם גרירה), תלמידים, רכישות ו-Webhooks, מכשירים וגישה, הגדרות ויומן פעולות |
| `/api/webhooks/purchase` · `/refund` | נקודות הכניסה מ-Zapier |
| `/api/webhooks/bunny` | עדכוני סטטוס עיבוד וידאו מ-Bunny |

**סטאק:** Next.js 16 (App Router) · Drizzle + Neon Postgres · Better Auth (מייל+סיסמה, קישור קסם) · Resend + React Email · Bunny Stream · Vercel Blob · zod · Vitest · Playwright.

**עיצוב:** הטוקנים, הרכיבים, הלוגו והגופנים הועתקו מ-TV OS (`app/tvos/globals.css`, `app/tvos/skin.css`, `public/logo-mark.png`). תוספות של הקורסים בלבד נמצאות ב-`app/academy.css`. החריגה היחידה: בערכת הצבעים הבהירה ארבעה צבעי טקסט הוכהו מעט כדי לעמוד בניגודיות WCAG AA (מתועד בסוף `academy.css`). הערכה הכהה זהה ל-TV OS.

---

## פיתוח מקומי

דרישות: Node 20+, ‏Postgres מקומי (או Neon branch).

```bash
npm install
```

```bash
cp .env.example .env.local
```

ממלאים ב-`.env.local` לפחות את: `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `BETTER_AUTH_SECRET` (`openssl rand -base64 32`), `BETTER_AUTH_URL=http://localhost:3000`, `NEXT_PUBLIC_APP_URL=http://localhost:3000`, `PURCHASE_WEBHOOK_SECRET`, `ADMIN_EMAILS`, `SEED_PASSWORD`.

```bash
npm run db:migrate
```

```bash
npm run db:seed
```

```bash
npm run dev
```

- ה-seed יוצר את המנהלים מ-`ADMIN_EMAILS`, תלמיד דמו `student@example.com` וקורס דמו (`video-101`: 2 פרקים, 4 שיעורים). אם `SEED_PASSWORD` מוגדר, כולם מקבלים את הסיסמה הזו. **רק לפיתוח ול-preview, לא לפרודקשן.**
- **מיילים לא נשלחים מקומית.** כשאין `RESEND_API_KEY` (או כש-`EMAIL_TRANSPORT=file`) כל מייל נכתב כקובץ JSON לתיקייה `.outbox/` ומסומן ביומן המיילים כ-`skipped`.
- **קבצים** נשמרים מקומית ב-`.local-blob/` כשאין `BLOB_READ_WRITE_TOKEN`.
- **וידאו:** בלי מפתחות Bunny אמיתיים הנגן מקבל קישור חתום אבל לא יתנגן. כל השאר עובד.

## בדיקות

בדיקות יחידה (Vitest), כ-50 בדיקות: חתימת טוקנים של Bunny, נרמול payload ו-idempotency, חוקי גישה ו-drip, שדות מיזוג במייל, מגבלת מכשירים, חוקי השלמת שיעור, HMAC ו-redirect בטוח:

```bash
npm test
```

בדיקות E2E (Playwright) רצות מול build של פרודקשן ודורשות DB אחרי seed:

```bash
npm run build
```

```bash
npm run test:e2e
```

התרחישים:
- רכישה → מייל (ב-`.outbox`) → כניסה בקישור קסם → צפייה → התקדמות.
- מנהל בונה קורס: פרקים, שיעורים, סידור במקלדת, תצוגת תלמיד.
- מגבלת מכשירים: מכשיר רביעי מנתק את הישן ביותר, והמנהל רואה ומנתק.
- סריקת נגישות (axe, WCAG 2.1 AA) על כל המסכים העיקריים, בערכה כהה ובהירה.

Playwright מפעיל את השרת עם `EMAIL_TRANSPORT=file` ו-`DISABLE_RATE_LIMIT=1`, כדי שעשרות הכניסות בבדיקות לא ייחסמו. אם כבר רץ שרת על פורט 3000 הוא ישתמש בו, ולכן כדאי להפעיל אותו עם אותם משתנים. `DISABLE_RATE_LIMIT` אסור בפרודקשן.

---

## פריסה ל-Vercel

1. **פרויקט:** מייבאים את הריפו ב-Vercel (Framework: Next.js, ללא שינויים בהגדרות ה-build).
2. **מסד נתונים:** Storage → Marketplace → **Neon** → מחברים לפרויקט. Vercel מוסיף את `DATABASE_URL` ואת `DATABASE_URL_UNPOOLED` אוטומטית.
3. **קבצים:** Storage → **Blob** → יוצרים store ומחברים. `BLOB_READ_WRITE_TOKEN` נוסף אוטומטית. הקבצים מוגשים רק דרך `/api/files/...` אחרי בדיקת הרשאה, ואף פעם לא בקישור ישיר.
4. **משתני סביבה** (Settings → Environment Variables, ל-Production ול-Preview בנפרד):

| משתנה | מה שמים |
| --- | --- |
| `BETTER_AUTH_SECRET` | מחרוזת אקראית ארוכה (`openssl rand -base64 32`), שונה לכל סביבה |
| `BETTER_AUTH_URL`, `NEXT_PUBLIC_APP_URL` | הכתובת הציבורית, למשל `https://courses.tvprod.co.il` |
| `ADMIN_EMAILS` | מיילים של הצוות, מופרדים בפסיק |
| `RESEND_API_KEY`, `EMAIL_FROM` | ראו "Resend" למטה |
| `PURCHASE_WEBHOOK_SECRET` | מחרוזת אקראית ארוכה, משותפת עם Zapier |
| `PURCHASE_WEBHOOK_HMAC_SECRET` | אופציונלי, רק לספק שחותם את הבקשה |
| `BUNNY_STREAM_LIBRARY_ID`, `BUNNY_STREAM_API_KEY`, `BUNNY_STREAM_TOKEN_AUTH_KEY`, `BUNNY_CDN_HOSTNAME`, `BUNNY_WEBHOOK_SECRET` | ראו "Bunny Stream" למטה |

   **לא מגדירים בפרודקשן:** `SEED_PASSWORD`, `EMAIL_TRANSPORT=file`, `DISABLE_RATE_LIMIT`.

5. **מיגרציות:** מריצים מהמחשב, מול ה-URL הלא-מאוגד של Neon:

```bash
DATABASE_URL_UNPOOLED="<מ-Vercel>" npm run db:migrate
```

6. **מנהלים:** מריצים seed פעם אחת (בלי `SEED_PASSWORD`):

```bash
DATABASE_URL_UNPOOLED="<מ-Vercel>" ADMIN_EMAILS="admin@…" npm run db:seed
```

   המנהלים נכנסים בפעם הראשונה דרך "שכחתי סיסמה" או קישור קסם. אפשר למחוק את קורס הדמו מהאדמין.

7. **דומיין:** Settings → Domains. אחרי שהדומיין מחובר מעדכנים את `BETTER_AUTH_URL` ו-`NEXT_PUBLIC_APP_URL` ועושים Redeploy.
8. **בדיקה אחרי פריסה:** אדמין → **הכנה להשקה**. המסך בודק בזמן אמת מול Bunny ו-Resend (קריאה בלבד: לא נוצר ולא נשלח כלום) ומול מסד הנתונים, ומסמן כל סעיף כ"תקין", "מומלץ לסדר", "חייב תיקון" או "לבדיקה ידנית", עם הוראות תיקון בעברית. כל עוד יש סעיף "חייב תיקון", בדשבורד מופיעה התראה. המסך מציג סטטוס בלבד, לעולם לא ערכים סודיים.

   מה נבדק:
   - **האתר:** כתובת האתר ב-`NEXT_PUBLIC_APP_URL` (ושהיא תואמת ל-`BETTER_AUTH_URL` ולכתובת שבה פתחתם את האתר), מפתח ההתחברות, דומיין משלכם.
   - **רכישות:** סוד ה-Webhook, שלכל קורס מפורסם יש מוצר משויך, שהגיעה רכישה מ-Zapier, ורכישות שנכשלו ולא טופלו.
   - **מיילים:** שהמיילים באמת נשלחים (לא לקובץ), שהדומיין של `EMAIL_FROM` מאומת ב-Resend, ומה קרה במייל האחרון.
   - **וידאו:** שמפתח ה-API של Bunny עובד, ושהגנת הקישורים פעילה: קישור עם חתימה שגויה נחסם וקישור חתום נטען. סרטונים שתקועים ב"בעיבוד" אפשר לרענן בלחיצה. הגדרות שאי אפשר לבדוק מבחוץ (Direct play, Allowed domains, DRM) מסמנים ידנית אחרי שבדקתם ב-Bunny.
   - **קבצים ותוכן:** אחסון Blob, קורס מפורסם, שיעורים ריקים ובלוקי וידאו בלי סרטון.

   גם בלי ה-Webhook של Bunny, סרטון שמסומן "בעיבוד" מתעדכן לבד כשתלמיד נכנס לשיעור.

---

## Bunny Stream

ב-Bunny: **Stream → הספרייה → ...**

**Security:**
- **Enable direct play** → כבוי (אחרת אפשר לפתוח את הקובץ בלי הנגן).
- **Allowed domains** → רק הדומיין שלנו (ו-`localhost` אם רוצים לבדוק מקומית).
- **Embed view token authentication** → פועל. מעתיקים את **Token authentication key** ל-`BUNNY_STREAM_TOKEN_AUTH_KEY`.
- **MediaCage Basic DRM** → פועל.

**API:**
- **Library ID** → `BUNNY_STREAM_LIBRARY_ID`.
- **API Key** של הספרייה (לא של החשבון) → `BUNNY_STREAM_API_KEY`.
- **CDN hostname** (`vz-xxxx.b-cdn.net`) → `BUNNY_CDN_HOSTNAME` (לתמונות ממוזערות).

**Webhook (עדכון "בעיבוד" → "מוכן"):**
- ממציאים סוד אקראי ושמים אותו ב-`BUNNY_WEBHOOK_SECRET`.
- ב-Bunny, תחת Webhook URL:

```
https://<הדומיין>/api/webhooks/bunny?secret=<BUNNY_WEBHOOK_SECRET>
```

**איך ההגנה עובדת:**
- הקישור לנגן נחתם בשרת בלבד: `SHA256(token_key + video_id + expires)`.
- הקישור תקף 3 שעות. אחרי זה Bunny מחזיר 403, כך שקישור שהועתק מפסיק לעבוד.
- קישור נחתם רק אחרי בדיקת סשן, חסימה, הרשמה פעילה ו-drip.
- הקוד שחותם (`lib/bunny.ts`) מסומן `server-only`. ייבוא שלו מרכיב לקוח מכשיל את ה-build.
- מעל הנגן מוצג סימן מים עם המייל והטלפון של התלמיד, שזז כל 20 שניות.

**העלאה:** מתוך עורך השיעור באדמין (העלאה ישירה ל-Bunny בפרוטוקול TUS), או ייבוא של Collection שלם לפרק.

---

## Zapier: רכישה בחשבונית ירוקה (Morning) → גישה לקורס

1. **באדמין:** רכישות ו-Webhooks → **מיפוי מוצרים** → מוסיפים שורה:
   - ספק: `greeninvoice`.
   - מזהה מוצר: **שם הפריט או מק״ט הקטלוג בדיוק כפי שהוא מופיע בחשבונית**.
   - קורס: בוחרים מהרשימה.
2. **ב-Zapier → Create Zap**:
   - **Trigger:** האפליקציה **Green Invoice (Morning)**, אירוע של מסמך/תשלום חדש (קבלה או חשבונית מס-קבלה). מחברים את החשבון ובוחרים מסמך לדוגמה.
   - **Action:** **Webhooks by Zapier → POST**:
     - **URL:** `https://<הדומיין>/api/webhooks/purchase`
     - **Payload Type:** `json`
     - **Headers:** `X-Webhook-Secret` = הערך של `PURCHASE_WEBHOOK_SECRET`

   **Data** (שמאל = שם השדה, ימין = השדה מהטריגר):

| שדה | ממפים מ- |
| --- | --- |
| `provider` | לכתוב `greeninvoice` |
| `transaction_id` | מזהה המסמך / מספר המסמך |
| `email` | מייל הלקוח |
| `name` | שם הלקוח |
| `phone` | טלפון הלקוח (אופציונלי, מופיע בסימן המים) |
| `product_id` | שם הפריט / מק״ט, **אותו ערך כמו במיפוי** |
| `amount` | סכום (אופציונלי) |
| `currency` | מטבע (אופציונלי) |

3. **Test** ב-Zapier. התגובה הצפויה: `{"status":"processed","user_created":true}`.
   - אם מתקבל **422**, המוצר לא ממופה. האירוע יופיע באדמין כ"נכשל"; מוסיפים מיפוי ולוחצים "נסה שוב".
   - **401** = סוד שגוי.
4. **החזרים:** Zap נוסף עם טריגר של מסמך זיכוי/החזר, אותה פעולה, אבל ל-`/api/webhooks/refund` עם אותו `transaction_id` של הרכישה. הגישה לקורס מוסרת מיד.

**טריגר משני, רב מסר (Responder):** טריגר "New subscriber added to list", ‏`provider` = `responder`, ‏`product_id` = שם הרשימה. ממפים את שם הרשימה לקורס באדמין. בלי `transaction_id` מניעת הכפילות מבוססת על מייל + מוצר + יום.

**הערות:**
- Zapier שולח לפעמים את אותו אירוע פעמיים. זה בסדר: התשובה תהיה `duplicate` ולא יישלח מייל שני.
- אפשר לשלוח גם `application/x-www-form-urlencoded`.
- שמות שדות נפוצים (`client_email`, `documentId`, `item_name`...) מזוהים אוטומטית.
- המסך "הגדרה" ברכישות מציג את כתובות ה-Webhook ודוגמת JSON להעתקה.

---

## Grow (משולם) → גישה לקורס + חשבונית מס קבלה במורנינג

תשלום בעמוד תשלום של Grow. ה-Webhook של Grow (בדשבורד: **עדכון לאחר ביצוע עסקה**, דוח "כל העסקאות", JSON) שולח לאתר, והאתר מעניק גישה, שולח את מייל הגישה, מפיק **חשבונית מס קבלה (סוג 320)** במורנינג ומעביר JSON מסודר ל-Zapier (וואטסאפ / Sheets).

**כתובת ה-Webhook ב-Grow:** `https://<הדומיין>/api/webhooks/grow?token=<GROW_WEBHOOK_TOKEN>`

| משתנה | תפקיד |
| --- | --- |
| `GROW_WEBHOOK_TOKEN` | **חובה.** סוד בכתובת (`?token=`). בלעדיו התשובה היא 401 |
| `GROW_WEBHOOK_KEY` | אופציונלי. אם מוגדר ו-Grow שולח מפתח בגוף (`webhookKey`), הם חייבים להיות זהים |
| `GROW_COURSE_MAP` | אופציונלי. JSON `{"שם מוצר": "course-slug"}`, נבדק אחרי המיפוי באדמין |
| `MORNING_API_KEY_ID`, `MORNING_API_KEY_SECRET` | מורנינג → הגדרות → כלי פיתוח → מפתחות API |
| `MORNING_INVOICE_ENABLED` | `true` בלבד מפעיל הפקת חשבוניות. אחרת מדלגים (הגישה עדיין ניתנת) |
| `ZAPIER_FORWARD_URL` | אופציונלי. Catch Hook של Zapier; מקבל JSON `{name,email,phone,amount,transaction_id,product,course,morning_doc_number,…}` |

**מיפוי מוצר → קורס:** כמו ב-Zapier. באדמין → רכישות → מיפוי מוצרים, עם `provider=grow` ומזהה מוצר = שם הפריט בדיוק (`הדרכה דיגיטלית - ההוק לשיווק!`). אם אין מיפוי ל-`grow` ויש מיפוי יחיד לאותו שם אצל ספק אחר (למשל `greeninvoice`), הוא משמש. שם הפריט נלקח מ-`productData[].name`, ואחרי זה מהתיאור / שם העמוד.

**התנהגות:**
- רק תשלום מוצלח מטופל; כל השאר מקבלים 200 `ignored`. מוצר לא ממופה נרשם כאירוע "נכשל" (אפשר "נסה שוב" אחרי שמוסיפים מיפוי) ומקבל 200 כדי ש-Grow לא ישלח שוב ושוב.
- אידמפוטנטיות לפי `grow:<transaction id>` (אותה לוגיקה כמו `/api/webhooks/purchase`): משלוח כפול לא מעניק ולא שולח מייל פעמיים.
- מורנינג: לקוח קיים לפי מייל או לקוח חדש, מסמך 320 עם הסכום ששולם (כולל מע״מ), אמצעי תשלום אשראי (bit / Apple Pay / Google Pay נרשמים כאפליקציית תשלום). מספר המסמך נשמר על האירוע; לעולם לא מופק פעמיים. אם מורנינג נכשל, הגישה כבר ניתנה, השגיאה נרשמת ומופיעה כפתור "נסה שוב" באדמין.
- ה-payload הגולמי (בלי נתוני כרטיס, טוקנים ומפתחות) נרשם בלוג של Vercel (`[grow] payload …`) ונשמר ב-`webhook_events.raw_payload`, כדי לכוונן אחרי עסקת הבדיקה הראשונה.

## Resend (מיילים)

1. ב-Resend → **Domains → Add Domain**. מומלץ תת-דומיין ייעודי, למשל `mail.tvprod.co.il`.
2. מוסיפים אצל ספק ה-DNS את רשומות ה-**SPF** (TXT/MX) וה-**DKIM** ש-Resend מציג, ומחכים לסטטוס **Verified**. מומלץ גם רשומת **DMARC** (`_dmarc` TXT, למשל `v=DMARC1; p=none;` להתחלה).
3. **API Keys → Create** עם הרשאת Sending בלבד לדומיין הזה → `RESEND_API_KEY`.
4. `EMAIL_FROM` = כתובת מהדומיין המאומת, למשל `TV Production <courses@mail.tvprod.co.il>`.
5. בדיקה: אדמין → קורס → **מייל גישה** → "שליחת מייל בדיקה אליי".

כל מייל נרשם ב-`email_log`. אם שליחה נכשלת הגישה לקורס נשארת, ובכרטיס התלמיד יש כפתור "שליחה חוזרת".

---

## אבטחה בקצרה

- **הרשאות:** כל עמוד תוכן ו-API בודק בשרת סשן, חסימה, הרשמה פעילה (או שיעור תצוגה מקדימה) ו-drip. קורס בטיוטה מחזיר 404 למי שאינו מנהל.
- **מכשירים:** ברירת מחדל 3 מכשירים במקביל. כניסה מהמכשיר הרביעי מנתקת את הישן ביותר, והוא רואה "נותקת כי החשבון מחובר במכשיר אחר".
- **כתובות IP:** מעל 5 כתובות ב-30 יום נוצרת התראה (לא חסימה), עם מייל אופציונלי.
- **הגדרות:** כל המגבלות משתנות באדמין → הגדרות. מנהל יכול לנתק מכשיר בודד או את כולם.
- **Webhooks:** סוד בהשוואה בזמן קבוע, HMAC אופציונלי, 60 בקשות לדקה ל-IP, גוף עד 64KB, idempotency.
- **התחברות:** הגבלת קצב (5 ניסיונות כניסה לדקה). קישורי קסם חד-פעמיים ונשמרים מגובבים. סיסמה זמנית מחייבת החלפה בכניסה הראשונה.
- **מעקב:** כל פעולת מנהל נרשמת ביומן הפעולות (אדמין → הגדרות → יומן פעולות). ייצוא CSV מוגן מפני הזרקת נוסחאות.

</div>
