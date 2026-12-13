import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ADMIN_EMAIL, passwordLogin } from "./helpers";

async function scan(page: Page, theme: "dark" | "light") {
  await page.evaluate((t) => {
    if (t === "light") document.documentElement.setAttribute("data-theme", "light");
    else document.documentElement.removeAttribute("data-theme");
  }, theme);
  await page.waitForTimeout(400); // let TV OS colour transitions settle before measuring contrast
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return r.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
}

for (const theme of ["dark", "light"] as const) {
  test(`WCAG 2.1 AA — public + student screens (${theme})`, async ({ page }) => {
    await page.goto("/login");
    expect(await scan(page, theme)).toEqual([]);
    await passwordLogin(page, "student@example.com");
    for (const url of ["/my", "/learn/video-101"]) {
      await page.goto(url);
      await page.waitForLoadState("domcontentloaded");
      expect(await scan(page, theme), url).toEqual([]);
    }
  });

  test(`WCAG 2.1 AA — admin screens (${theme})`, async ({ page }) => {
    await passwordLogin(page, ADMIN_EMAIL);
    for (const url of ["/admin", "/admin/courses", "/admin/students", "/admin/purchases", "/admin/purchases?tab=setup", "/admin/devices", "/admin/settings", "/admin/settings?tab=integrations", "/admin/setup"]) {
      await page.goto(url);
      expect(await scan(page, theme), url).toEqual([]);
    }
  });
}
