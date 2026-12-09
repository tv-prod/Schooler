import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth/auth-frame";
import { LoginForm } from "@/components/auth/login-form";
import { Notice } from "@/components/auth/password-field";
import { wasDeviceKicked } from "@/lib/devices";
import { he } from "@/lib/i18n/he";
import { safeNext } from "@/lib/safe-next";
import { currentDeviceId, getCurrentUser } from "@/lib/session";

export const metadata = { title: he.auth.loginTitle };

const ERRORS: Record<string, string> = {
  link_invalid: he.auth.linkInvalid,
  blocked: he.auth.blocked,
  too_many: he.auth.tooMany,
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next, "/");
  const user = await getCurrentUser();
  if (user && user.status === "active") redirect(next);
  const kicked = !user && (await wasDeviceKicked(await currentDeviceId()));
  const notice = sp.error ? ERRORS[sp.error] ?? he.common.error : kicked ? he.auth.kicked : sp.reset ? he.auth.resetDone : null;
  return (
    <AuthFrame title={he.auth.loginTitle} subtitle={he.auth.loginSubtitle}>
      {notice ? (
        <div style={{ marginBottom: 14 }}>
          <Notice kind={sp.reset ? "ok" : kicked && !sp.error ? "warn" : "err"}>{notice}</Notice>
        </div>
      ) : null}
      <LoginForm next={next} />
    </AuthFrame>
  );
}
