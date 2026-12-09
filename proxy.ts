import { NextResponse, type NextRequest } from "next/server";

const DEVICE_COOKIE = "tv_device";
const ONE_YEAR = 60 * 60 * 24 * 365;

function newDeviceId() {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * 1. Ensures every browser has a random device id in an httpOnly cookie (1 year),
 *    available on the *same* request so the very first login records it.
 * 2. Optimistic redirect to /login for protected areas when no session cookie exists.
 *    (Real authorization always happens on the server in pages, actions and routes.)
 */
export function proxy(req: NextRequest) {
  let deviceId = req.cookies.get(DEVICE_COOKIE)?.value;
  const isNew = !deviceId || !/^[a-f0-9]{36}$/.test(deviceId);
  if (isNew) deviceId = newDeviceId();

  const { pathname, search } = req.nextUrl;
  const hasSession = req.cookies.getAll().some((c) => c.name.endsWith("tv.session_token"));
  const protectedArea = pathname.startsWith("/admin") || pathname.startsWith("/my") || pathname.startsWith("/learn") || pathname.startsWith("/account");

  let res: NextResponse;
  if (protectedArea && !hasSession) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    res = NextResponse.redirect(url);
  } else if (isNew) {
    const reqHeaders = new Headers(req.headers);
    const cookie = req.headers.get("cookie");
    reqHeaders.set("cookie", `${cookie ? `${cookie}; ` : ""}${DEVICE_COOKIE}=${deviceId}`);
    res = NextResponse.next({ request: { headers: reqHeaders } });
  } else {
    res = NextResponse.next();
  }

  if (isNew) {
    res.cookies.set(DEVICE_COOKIE, deviceId!, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: ONE_YEAR,
    });
  }
  return res;
}

export const config = {
  matcher: ["/((?!api/webhooks|_next/static|_next/image|favicon.ico|logo-mark.svg|.*\\.(?:png|jpg|svg|webp|ico)$).*)"],
};
