import { expect, test } from "@playwright/test";
import { ADMIN_EMAIL, newLoggedIn, outbox, purchase, tempPasswordFrom, uniq } from "./helpers";

const UAS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile Safari/604.1",
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36",
];

test("4th device logs out the oldest one; admin sees and can revoke devices", async ({ browser, request }) => {
  const email = `${uniq("devices")}@example.com`;
  const r = await purchase(request, { provider: "greeninvoice", transaction_id: uniq("tx"), email, name: "בודק מכשירים", product_id: "course-video-101" });
  expect(r.status()).toBe(200);
  const password = tempPasswordFrom(outbox(email)[0]);

  const pages = [];
  for (const ua of UAS) {
    pages.push(await newLoggedIn(browser, email, password, ua));
    await pages[pages.length - 1].waitForTimeout(300); // distinct "last active" ordering
  }

  // Device 1 (oldest) was kicked and sees the notice.
  await pages[0].goto("/my");
  await pages[0].waitForURL(/\/login/);
  await expect(pages[0].getByText("נותקת כי החשבון מחובר במכשיר אחר")).toBeVisible();

  // Devices 2–4 are still signed in (temp password → asked to change it, not sent to /login).
  for (const p of pages.slice(1)) {
    await p.goto("/my");
    expect(new URL(p.url()).pathname).not.toBe("/login");
  }

  // Admin: device table shows 3 connected + 1 revoked by the limit.
  const admin = await newLoggedIn(browser, ADMIN_EMAIL);
  await admin.goto(`/admin/devices?q=${encodeURIComponent(email)}`);
  await admin.locator("a.lrow", { hasText: email }).click();
  const rows = admin.getByTestId("device-row");
  await expect(rows).toHaveCount(4);
  await expect(rows.filter({ hasText: "מחובר" })).toHaveCount(3);
  await expect(rows.filter({ hasText: "מגבלת מכשירים" })).toHaveCount(1);

  // Admin revokes the Android device → that browser is logged out immediately.
  admin.once("dialog", (d) => d.accept());
  await rows.filter({ hasText: "Android" }).getByRole("button", { name: /נתק מכשיר/ }).click();
  await expect(rows.filter({ hasText: "מחובר" })).toHaveCount(2);
  await pages[3].goto("/my");
  await pages[3].waitForURL(/\/login/);
});
