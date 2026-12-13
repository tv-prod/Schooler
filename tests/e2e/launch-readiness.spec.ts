import { expect, test } from "@playwright/test";
import { ADMIN_EMAIL, passwordLogin } from "./helpers";

test("launch readiness: admin sees every area, manual checks persist, students are kept out", async ({ page, browser }) => {
  await passwordLogin(page, ADMIN_EMAIL);
  await page.goto("/admin/setup");
  for (const g of ["site", "sales", "email", "video", "files", "content"]) {
    await expect(page.getByTestId(`setup-group-${g}`)).toBeVisible();
  }
  await expect(page.getByTestId("setup-summary")).toContainText("מוכנים");
  // the purchase webhook URL is offered for copying; secret values never are
  await expect(page.locator('[data-check="webhook_secret"]')).toContainText("/api/webhooks/purchase");
  const secret = process.env.PURCHASE_WEBHOOK_SECRET;
  if (secret) expect(await page.content()).not.toContain(secret);

  const drm = page.getByTestId("manual-bunny_drm");
  const was = await drm.isChecked();
  await drm.setChecked(!was);
  await expect(page.locator('[data-check="bunny_drm"]')).toHaveAttribute("data-status", was ? "manual" : "ok");
  await page.reload();
  await expect(page.getByTestId("manual-bunny_drm")).toBeChecked({ checked: !was });
  await page.getByTestId("manual-bunny_drm").setChecked(was); // leave as found
  await expect(page.locator('[data-check="bunny_drm"]')).toHaveAttribute("data-status", was ? "ok" : "manual");

  const student = await browser.newPage();
  await passwordLogin(student, "student@example.com");
  await student.goto("/admin/setup");
  await expect(student.getByText("אין הרשאה")).toBeVisible();
  await student.close();
});
