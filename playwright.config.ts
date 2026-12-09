import { defineConfig, devices } from "@playwright/test";
import { config } from "dotenv";

config({ path: [".env.local", ".env"], quiet: true });

const baseURL = process.env.E2E_BASE_URL || "http://localhost:3000";

/**
 * E2E against a production build: `npm run build && npm run test:e2e`.
 * Emails go to .outbox/ (EMAIL_TRANSPORT=file) — nothing is ever sent.
 * Needs a seeded DB with SEED_PASSWORD (see README).
 */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  reporter: [["list"]],
  use: { baseURL, locale: "he-IL", trace: "off", viewport: { width: 1360, height: 860 } },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1360, height: 860 } } }],
  webServer: {
    command: "npm run start",
    url: `${baseURL}/login`,
    reuseExistingServer: true,
    timeout: 120_000,
    env: { EMAIL_TRANSPORT: "file", DISABLE_RATE_LIMIT: "1" },
  },
});
