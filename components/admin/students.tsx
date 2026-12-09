"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  addStudent,
  resendAccess,
  sendMagicLink,
  sendPasswordReset,
  setEnrollmentStatus,
  setExpiry,
  setUserBlocked,
  type Result,
} from "@/app/(admin)/admin/students/actions";
import { Icon } from "@/components/ui/icon";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";
import { he } from "@/lib/i18n/he";

const t = he.admin.students;

export function AddStudentButton({ courses }: { courses: { id: string; title: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [v, setV] = useState({ email: "", name: "", phone: "", courseId: courses[0]?.id ?? "", sendEmail: true });
  return (
    <>
      <button type="button" className="btn primary" onClick={() => setOpen(true)} disabled={!courses.length}>
        <Icon name="userPlus" size={16} />
        {t.add}
      </button>
      <Modal
        title={t.add}
        open={open}
        onClose={() => setOpen(false)}
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await addStudent(v);
            if (!r.ok) return toast(r.error, "err");
            toast(r.message);
            setOpen(false);
            setV({ ...v, email: "", name: "", phone: "" });
            router.refresh();
          });
        }}
        footer={
          <>
            <button className="btn primary" disabled={pending}>{pending ? he.common.loading : t.add}</button>
            <button type="button" className="btn ghost" onClick={() => setOpen(false)}>{he.common.cancel}</button>
          </>
        }
      >
        <div className="field">
          <label htmlFor="as-email">{t.email}</label>
          <input id="as-email" className="fld boxed" type="email" dir="ltr" required value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} />
        </div>
        <div className="two">
          <div className="field">
            <label htmlFor="as-name">{t.name}</label>
            <input id="as-name" className="fld boxed" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} maxLength={200} />
          </div>
          <div className="field">
            <label htmlFor="as-phone">{t.phone}</label>
            <input id="as-phone" className="fld boxed" dir="ltr" type="tel" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} maxLength={40} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="as-course">{t.course}</label>
          <select id="as-course" className="fld boxed" value={v.courseId} onChange={(e) => setV({ ...v, courseId: e.target.value })}>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>{c.title}</option>
            ))}
          </select>
        </div>
        <label className="check">
          <input type="checkbox" className="cb" checked={v.sendEmail} onChange={(e) => setV({ ...v, sendEmail: e.target.checked })} />
          {t.sendEmail}
        </label>
      </Modal>
    </>
  );
}

/** Drawer shell: Escape / backdrop close back to the table URL, focus moves into the panel. */
export function DrawerShell({ closeHref, title, children }: { closeHref: string; title: string; children: React.ReactNode }) {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const on = (e: KeyboardEvent) => e.key === "Escape" && router.push(closeHref, { scroll: false });
    document.addEventListener("keydown", on);
    return () => document.removeEventListener("keydown", on);
  }, [closeHref, router]);
  return (
    <>
      <div className="overlay" style={{ padding: 0 }} onMouseDown={() => router.push(closeHref, { scroll: false })} aria-hidden />
      <div ref={ref} className="drawer" role="dialog" aria-modal="true" aria-label={title}>
        {children}
      </div>
    </>
  );
}

function useAct() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<Result>, confirmText?: string) => {
    if (confirmText && !confirm(confirmText)) return;
    start(async () => {
      const r = await fn();
      toast(r.ok ? r.message : r.error, r.ok ? "ok" : "err");
      router.refresh();
    });
  };
  return { pending, run };
}

export function StudentActions({
  enrollmentId,
  userId,
  enrollmentStatus,
  userBlocked,
  expiresAt,
}: {
  enrollmentId: string;
  userId: string;
  enrollmentStatus: string;
  userBlocked: boolean;
  expiresAt: string;
}) {
  const { pending, run } = useAct();
  const [exp, setExp] = useState(expiresAt);
  return (
    <div className="vstack" style={{ gap: 10 }}>
      <div className="hstack" style={{ gap: 8 }}>
        <button type="button" className="btn sm" disabled={pending} onClick={() => run(() => resendAccess(enrollmentId))}>
          <Icon name="mail" size={14} />
          {t.resendAccess}
        </button>
        <button type="button" className="btn sm" disabled={pending || userBlocked} onClick={() => run(() => sendMagicLink(userId))}>
          <Icon name="link" size={14} />
          {t.sendMagic}
        </button>
        <button type="button" className="btn sm" disabled={pending} onClick={() => run(() => sendPasswordReset(userId))}>
          <Icon name="key" size={14} />
          {t.resetPassword}
        </button>
      </div>
      <form
        className="hstack"
        style={{ gap: 8 }}
        onSubmit={(e) => {
          e.preventDefault();
          run(() => setExpiry(enrollmentId, exp || null));
        }}
      >
        <label htmlFor="exp" className="label" style={{ margin: 0 }}>{t.expiresAt}</label>
        <input id="exp" type="date" className="fld boxed" style={{ flex: "0 1 170px" }} value={exp} onChange={(e) => setExp(e.target.value)} />
        <button className="btn sm" disabled={pending}>{t.changeExpiry}</button>
        {exp ? (
          <button type="button" className="btn ghost sm" disabled={pending} onClick={() => { setExp(""); run(() => setExpiry(enrollmentId, null)); }}>
            {t.noExpiry}
          </button>
        ) : null}
      </form>
      <div className="hstack" style={{ gap: 8 }}>
        {enrollmentStatus === "removed" ? (
          <button type="button" className="btn sm" disabled={pending} onClick={() => run(() => setEnrollmentStatus(enrollmentId, "active"))}>
            <Icon name="undo" size={14} />
            {t.restore}
          </button>
        ) : (
          <button type="button" className="btn sm danger" disabled={pending} onClick={() => run(() => setEnrollmentStatus(enrollmentId, "removed"), `${t.remove}?`)}>
            <Icon name="x" size={14} />
            {t.remove}
          </button>
        )}
        {userBlocked ? (
          <button type="button" className="btn sm" disabled={pending} onClick={() => run(() => setUserBlocked(userId, false))}>
            <Icon name="undo" size={14} />
            {t.unblock}
          </button>
        ) : (
          <button type="button" className="btn sm danger" disabled={pending} onClick={() => run(() => setUserBlocked(userId, true), `${t.block}?`)}>
            <Icon name="ban" size={14} />
            {t.block}
          </button>
        )}
      </div>
    </div>
  );
}

export function NoEnrollmentActions({ userId, userBlocked }: { userId: string; userBlocked: boolean }) {
  const { pending, run } = useAct();
  return (
    <div className="hstack" style={{ gap: 8 }}>
      <button type="button" className="btn sm" disabled={pending || userBlocked} onClick={() => run(() => sendMagicLink(userId))}>{t.sendMagic}</button>
      <button type="button" className="btn sm danger" disabled={pending} onClick={() => run(() => setUserBlocked(userId, !userBlocked))}>
        {userBlocked ? t.unblock : t.block}
      </button>
    </div>
  );
}

export function DrawerNav({ prev, next, close }: { prev: string | null; next: string | null; close: string }) {
  return (
    <div className="hstack" style={{ gap: 4, marginInlineStart: "auto" }}>
      {prev ? (
        <Link href={prev} scroll={false} className="btn ghost sm icon" aria-label={he.common.prev}>
          <Icon name="chevronRight" size={16} />
        </Link>
      ) : null}
      {next ? (
        <Link href={next} scroll={false} className="btn ghost sm icon" aria-label={he.common.next}>
          <Icon name="chevronLeft" size={16} />
        </Link>
      ) : null}
      <Link href={close} scroll={false} className="btn ghost sm icon" aria-label={he.common.close} data-autofocus>
        <Icon name="x" size={16} />
      </Link>
    </div>
  );
}
