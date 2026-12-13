import path from "node:path";
import { expect, test } from "@playwright/test";
import { ADMIN_EMAIL, passwordLogin, uniq } from "./helpers";

test("admin builds a course: chapters, lessons, reorder, lesson editor, student preview", async ({ page }) => {
  await passwordLogin(page, ADMIN_EMAIL);
  await page.goto("/admin/courses/new");
  const slug = uniq("e2e");
  await page.fill("#title", "קורס בדיקות אוטומטיות");
  await page.fill("#slug", slug);
  await expect(page.getByTestId("slug-preview")).toContainText(`/learn/${slug}`);

  // Cover: picked as a file (no URL field), previewed, then saved with the course.
  await expect(page.locator("#coverUrl")).toHaveCount(0);
  await page.setInputFiles("#cover-file", path.join(__dirname, "fixtures/cover.png"));
  await expect(page.getByText("התמונה הועלתה ותצורף לקורס")).toBeVisible();
  await expect(page.locator("img.cover-prev")).toBeVisible();

  await page.getByRole("button", { name: "יצירה" }).click();
  await page.waitForURL(/\/admin\/courses\/[0-9a-f-]{36}/);
  const courseId = page.url().split("/").pop()!.split("?")[0];
  const cover = await page.request.get(`/api/files/cover/${courseId}`);
  expect(cover.status()).toBe(200);
  expect(cover.headers()["content-type"]).toBe("image/png");

  await page.fill("#new-chapter", "פרק שני");
  await page.getByRole("button", { name: "פרק חדש" }).click();
  await expect(page.locator(".bchap")).toHaveCount(2); // default chapter + new one

  const ch = page.locator(".bchap").first();
  for (const t of ["פתיחה", "סיכום"]) {
    await ch.getByPlaceholder("שם השיעור").fill(t);
    await ch.getByRole("button", { name: "שיעור חדש" }).click();
    await expect(ch.locator(`[data-testid=lesson-item] input[value="${t}"]`)).toHaveCount(1);
  }
  await page.reload();
  await expect(page.getByTestId("lesson-item")).toHaveCount(2);

  // Keyboard reorder (accessible drag & drop) persists.
  const titles = () => page.locator(".bchap").first().locator("[data-testid=lesson-item] input").evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  await page.getByRole("button", { name: "גרירת שיעור פתיחה" }).focus();
  // dnd-kit's keyboard sensor needs a frame between steps.
  for (const key of ["Space", "ArrowDown", "Space"]) {
    await page.keyboard.press(key);
    await page.waitForTimeout(250);
  }
  await expect.poll(async () => (await page.reload(), titles()), { timeout: 10_000 }).toEqual(["סיכום", "פתיחה"]);

  // Lesson editor opens; preview-as-student renders the lesson in the learning screen.
  await page.getByTestId("lesson-item").filter({ has: page.locator('input[value="פתיחה"]') }).getByRole("link").click();
  await expect(page.getByTestId("block").first()).toBeVisible();
  await page.goto(`/learn/${slug}?as=student`);
  await page.waitForURL(new RegExp(`/learn/${slug}/[0-9a-f-]{36}`));
  await expect(page.locator(".lside")).toBeVisible();
  await expect(page.locator(".lrow")).toHaveCount(2);

  // Delete it from the courses list (confirmation dialog, then gone).
  await page.goto("/admin/courses");
  const card = page.getByTestId("course-card").filter({ hasText: `/${slug}` });
  await card.getByTestId("delete-course").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("קורס בדיקות אוטומטיות");
  await dialog.getByRole("button", { name: "מחיקה לצמיתות" }).click();
  await expect(card).toHaveCount(0);
  expect((await page.request.get(`/api/files/cover/${courseId}`)).status()).toBe(404);
});

test("students cannot reach admin pages", async ({ page }) => {
  await passwordLogin(page, "student@example.com");
  const r = await page.goto("/admin");
  expect(r?.status()).toBe(403);
});
