import Link from "next/link";
import { AuthFrame } from "@/components/auth/auth-frame";
import { NewPasswordForm } from "@/components/auth/new-password-form";
import { Notice } from "@/components/auth/password-field";
import { he } from "@/lib/i18n/he";

export const metadata = { title: he.auth.resetTitle };

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const { token, error } = await searchParams;
  return (
    <AuthFrame title={he.auth.resetTitle}>
      {!token || error ? (
        <div style={{ display: "grid", gap: 12 }}>
          <Notice kind="err">{he.auth.linkInvalid}</Notice>
          <Link href="/forgot-password" className="btn block" style={{ height: 40 }}>{he.auth.forgot}</Link>
        </div>
      ) : (
        <NewPasswordForm mode="reset" token={token} />
      )}
    </AuthFrame>
  );
}
