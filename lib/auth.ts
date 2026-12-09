import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins/magic-link";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { DEVICE_COOKIE, onSessionCreated, readCookie } from "./devices";
import { sendMagicLinkEmail, sendResetPasswordEmail } from "./email/send";
import { env } from "./env";
import { magicLinkUrlFromToken } from "./magic-link";

function headersOf(ctx: { headers?: Headers; request?: Request } | null | undefined) {
  return ctx?.headers ?? ctx?.request?.headers ?? null;
}

function clientIp(h: Headers | null) {
  const xff = h?.get("x-forwarded-for");
  return xff ? xff.split(",")[0].trim() : (h?.get("x-real-ip") ?? null);
}

function createAuth() {
  const db = getDb();
  return betterAuth({
    appName: "TV Academy",
    baseURL: process.env.BETTER_AUTH_URL || env.appUrl(),
    secret: process.env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.appUrl()],
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        users: schema.users,
        session: schema.sessions,
        account: schema.accounts,
        verification: schema.verifications,
        rateLimit: schema.rateLimits,
      },
    }),
    user: {
      modelName: "users",
      additionalFields: {
        phone: { type: "string", required: false, input: false },
        role: { type: "string", required: false, input: false, defaultValue: "student" },
        status: { type: "string", required: false, input: false, defaultValue: "active" },
        mustChangePassword: { type: "boolean", required: false, input: false, defaultValue: false },
        lastLoginAt: { type: "date", required: false, input: false },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
      // no cookieCache: revocations (refund, device limit, admin) must apply immediately
      additionalFields: {
        deviceId: { type: "string", required: false, input: false },
      },
    },
    emailAndPassword: {
      enabled: true,
      disableSignUp: true, // accounts are created by purchases or by admins
      minPasswordLength: 8,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 60 * 60,
      sendResetPassword: async ({ user, url }) => {
        await sendResetPasswordEmail(user.email, url, user.id);
      },
    },
    rateLimit: {
      enabled: process.env.DISABLE_RATE_LIMIT !== "1",
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-in/magic-link": { window: 60, max: 3 },
        "/request-password-reset": { window: 60, max: 3 },
      },
    },
    advanced: {
      cookiePrefix: "tv",
      database: { generateId: "uuid" },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({
            data: {
              ...user,
              email: String(user.email).trim().toLowerCase(),
              role: env.adminEmails().includes(String(user.email).toLowerCase()) ? "admin" : (user.role ?? "student"),
            },
          }),
        },
      },
      account: {
        update: {
          // a user who picked their own password (reset / change) no longer needs to change it
          after: async (account) => {
            if (account.providerId === "credential" && account.password) {
              await db.update(schema.users).set({ mustChangePassword: false }).where(eq(schema.users.id, account.userId));
            }
          },
        },
      },
      session: {
        create: {
          before: async (session, ctx) => {
            const u = await db.query.users.findFirst({ where: eq(schema.users.id, session.userId), columns: { status: true } });
            if (u?.status === "blocked") throw new APIError("FORBIDDEN", { message: "ACCOUNT_BLOCKED", code: "ACCOUNT_BLOCKED" });
            const deviceId = readCookie(headersOf(ctx)?.get("cookie"), DEVICE_COOKIE);
            return { data: { ...session, deviceId } };
          },
          after: async (session, ctx) => {
            const h = headersOf(ctx);
            await onSessionCreated({
              userId: session.userId,
              sessionId: session.id,
              deviceId: (session.deviceId as string | null) ?? readCookie(h?.get("cookie"), DEVICE_COOKIE),
              ip: session.ipAddress ?? clientIp(h),
              userAgent: session.userAgent ?? h?.get("user-agent") ?? null,
            });
          },
        },
      },
    },
    plugins: [
      magicLink({
        storeToken: "hashed",
        expiresIn: 60 * 20,
        disableSignUp: true,
        sendMagicLink: async ({ email, token, url }) => {
          const user = await db.query.users.findFirst({ where: eq(schema.users.email, email.toLowerCase()) });
          // Don't reveal whether an email exists; just don't send to unknown/blocked addresses.
          if (!user || user.status === "blocked") return;
          const next = new URL(url).searchParams.get("callbackURL");
          await sendMagicLinkEmail(user.email, magicLinkUrlFromToken(token, next), user.id);
        },
      }),
      nextCookies(),
    ],
  });
}

type Auth = ReturnType<typeof createAuth>;
const g = globalThis as unknown as { __tvAuth?: Auth };

/** Lazily constructed so builds don't need env/DB. */
export function getAuth(): Auth {
  g.__tvAuth ??= createAuth();
  return g.__tvAuth;
}

export type AuthSession = NonNullable<Awaited<ReturnType<Auth["api"]["getSession"]>>>;
