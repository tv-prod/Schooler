import Link from "next/link";
import { AuthFrame } from "@/components/auth/auth-frame";
import { NewPasswordForm } from "@/components/auth/new-password-form";
import { he } from "@/lib/i18n/he";
import { safeNext } from "@/lib/safe-next";
import { requireUser } from "@/lib/session";

export const metadata = { title: he.auth.changeTitle };

export default async function ChangePasswordPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const user = await requireUser("/account/password");
  const next = safeNext((await searchParams).next, "/");
  return (
    <AuthFrame title={he.auth.changeTitle} subtitle={user.mustChangePassword ? he.auth.changeHelp : undefined}>
      <NewPasswordForm mode="change" next={next} />
      <div style={{ textAlign: "center" }}>
        <Link href={next} className="small">{he.auth.changeLater}</Link>
      </div>
    </AuthFrame>
  );
}
