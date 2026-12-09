import "server-only";
import { eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getAuth } from "./auth";
import { DEVICE_COOKIE } from "./devices";

export type CurrentUser = {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  role: "admin" | "student";
  status: "active" | "blocked";
  mustChangePassword: boolean;
  sessionId: string;
  deviceId: string | null;
};

/** Validates the session against the DB on every request (no cookie cache). */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const h = await headers();
  const s = await getAuth().api.getSession({ headers: h });
  if (!s) return null;
  // Re-read authoritative fields (role/status) from our table.
  const u = await db.query.users.findFirst({ where: eq(users.id, s.user.id) });
  if (!u) return null;
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    phone: u.phone ?? null,
    role: u.role,
    status: u.status,
    mustChangePassword: u.mustChangePassword,
    sessionId: s.session.id,
    deviceId: (s.session as { deviceId?: string | null }).deviceId ?? null,
  };
});

export async function currentDeviceId() {
  return (await cookies()).get(DEVICE_COOKIE)?.value ?? null;
}

export async function clientIp() {
  const h = await headers();
  const xff = h.get("x-forwarded-for");
  return xff ? xff.split(",")[0].trim() : h.get("x-real-ip");
}

/** For pages: redirect to /login (with a "kicked" notice if this device was revoked). */
export async function requireUser(next?: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) {
    const qs = new URLSearchParams();
    if (next) qs.set("next", next);
    redirect(`/login${qs.size ? `?${qs}` : ""}`);
  }
  if (user.status === "blocked") redirect("/login?error=blocked");
  return user;
}

/** For admin pages and actions. Non-admins get 403. */
export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireUser("/admin");
  if (user.role !== "admin") forbidden();
  return user;
}
