import { NextResponse, type NextRequest } from "next/server";
import { getAuth } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";

export const dynamic = "force-dynamic";

/**
 * Quick-login link from emails: /auth/magic?token=…
 * Verifies the single-use token server-side (Better Auth magic-link plugin), sets the
 * session cookie and redirects to a CLEAN url (token never stays in the address bar).
 */
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  const next = safeNext(req.nextUrl.searchParams.get("next"), "/");
  const fail = (code: string) => {
    const r = NextResponse.redirect(new URL(`/login?error=${code}`, req.nextUrl.origin), 303);
    r.headers.set("Referrer-Policy", "no-referrer");
    return r;
  };
  if (!token || token.length > 256) return fail("link_invalid");

  let authRes: Response;
  try {
    authRes = await getAuth().api.magicLinkVerify({
      query: { token, callbackURL: next, errorCallbackURL: "/login?error=link_invalid" },
      headers: req.headers,
      asResponse: true,
    });
  } catch (err) {
    const status = (err as { statusCode?: number; status?: number }).statusCode;
    return fail(status === 403 ? "blocked" : "link_invalid");
  }

  const location = authRes.headers.get("location");
  if (authRes.status === 403) return fail("blocked");
  if (authRes.status === 429) return fail("too_many");
  if (!location) return fail("link_invalid");

  const dest = new URL(location, req.nextUrl.origin);
  if (dest.origin !== req.nextUrl.origin) return fail("link_invalid");
  // Better Auth sends used / expired tokens to the error URL with its own code (INVALID_TOKEN, EXPIRED_TOKEN…).
  if (dest.pathname === "/login" && dest.searchParams.has("error")) return fail("link_invalid");
  dest.searchParams.delete("token");
  const res = NextResponse.redirect(dest, 303);
  for (const c of authRes.headers.getSetCookie()) res.headers.append("set-cookie", c);
  res.headers.set("Referrer-Policy", "no-referrer");
  res.headers.set("Cache-Control", "no-store");
  return res;
}
