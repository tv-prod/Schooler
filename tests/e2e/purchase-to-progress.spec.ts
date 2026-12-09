import { expect, test } from "@playwright/test";
import { magicLinkFrom, outbox, purchase, uniq } from "./helpers";

test("purchase → access email → magic-link login → watch → progress", async ({ page, request }) => {
  const email = `${uniq("buyer")}@example.com`;
  const tx = uniq("tx");
  const payload = { provider: "greeninvoice", transaction_id: tx, email, name: "דנה בודקת", phone: "050-0000000", product_id: "course-video-101" };

  // 1. Zapier posts the purchase twice (retries happen) → one user, one email.
  const first = await purchase(request, payload);
  expect(first.status()).toBe(200);
  expect(await first.json()).toMatchObject({ status: "processed", user_created: true });
  const again = await purchase(request, payload);
  expect((await again.json()).status).toBe("duplicate");
  const mails = outbox(email);
  expect(mails).toHaveLength(1);
  expect(mails[0].subject).toContain("צילום ועריכת וידאו 101");

  // 2. Magic link logs in, lands in the course, and the token is gone from the URL.
  const link = magicLinkFrom(mails[0]);
  await page.goto(link);
  await page.waitForURL(/\/learn\/video-101\/[0-9a-f-]{36}/);
  expect(page.url()).not.toContain("token=");

  // 3. Open the first (video) lesson: signed embed + watermark with the buyer's email.
  await page.locator(".lrow").first().click();
  const iframe = page.locator(".vbox iframe").first();
  await expect(iframe).toHaveAttribute("src", /token=[0-9a-f]{64}&expires=\d+/);
  await expect(page.locator(".wm")).toContainText(email);
  const lessonId = page.url().split("/").pop()!.split("?")[0];

  // 4. Progress: player.js events are simulated through the same API the player calls.
  let r = await page.request.post("/api/progress", { data: { lessonId, event: { type: "video", percent: 50, position: 60 } } });
  expect(await r.json()).toMatchObject({ tracked: true, completed: false });
  r = await page.request.post("/api/progress", { data: { lessonId, event: { type: "video", percent: 90, position: 110 } } });
  expect(await r.json()).toMatchObject({ completed: true });
  await page.reload();
  await expect(page.locator(".lrow[aria-current=page] .ic.ok")).toHaveCount(1);

  // 5. Dashboard shows the progress.
  await page.goto("/my");
  await expect(page.locator(".ccard").filter({ hasText: "צילום ועריכת וידאו 101" })).toContainText("1/4");

  // 6. The magic link is single-use.
  const other = await page.context().browser()!.newContext();
  const p2 = await other.newPage();
  await p2.goto(link);
  await p2.waitForURL(/\/login/);
  await other.close();
});

test("webhook rejects a missing or wrong secret", async ({ request }) => {
  const r1 = await request.post("/api/webhooks/purchase", { data: { email: "x@example.com", product_id: "course-video-101" } });
  expect(r1.status()).toBe(401);
  const r2 = await request.post("/api/webhooks/purchase", { headers: { "X-Webhook-Secret": "wrong" }, data: { email: "x@example.com", product_id: "course-video-101" } });
  expect(r2.status()).toBe(401);
});
