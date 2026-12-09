"use client";

import { useState, useTransition } from "react";
import { resetEmailTemplate, saveEmailTemplate, sendTestAccessEmail } from "@/app/(admin)/admin/courses/actions";
import { toast } from "@/components/ui/toast";
import { he } from "@/lib/i18n/he";

export function EmailTemplateForm({ courseId, initial, source }: { courseId: string | null; initial: { subject: string; body: string }; source: string }) {
  const [subject, setSubject] = useState(initial.subject);
  const [body, setBody] = useState(initial.body);
  const [pending, start] = useTransition();
  return (
    <form
      className="card pad vstack"
      style={{ maxWidth: 760 }}
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveEmailTemplate(courseId, { subject, body });
          toast(r.ok ? he.common.saved : r.error, r.ok ? "ok" : "err");
        });
      }}
    >
      <p className="small mut">{he.admin.settings.mergeFields}</p>
      {courseId && source !== "course" ? <p className="small banner info">התבנית הנוכחית היא ברירת המחדל. שמירה תיצור תבנית ייעודית לקורס.</p> : null}
      <div className="field">
        <label className="label" htmlFor="tpl-subject">{he.admin.settings.subject}</label>
        <input id="tpl-subject" className="fld boxed" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} required />
      </div>
      <div className="field">
        <label className="label" htmlFor="tpl-body">{he.admin.settings.body}</label>
        <textarea id="tpl-body" className="fld boxed area" rows={10} value={body} onChange={(e) => setBody(e.target.value)} required />
        <span className="hint">שורה שמכילה רק {"{{קישור}}"} הופכת לכפתור &quot;{he.email.quickLogin}&quot;. שורת {"{{סיסמה}}"} מוחלפת ב&quot;{he.email.passwordUnchanged}&quot; למשתמשים קיימים.</span>
      </div>
      <div className="hstack">
        <button className="btn primary" disabled={pending}>{he.common.save}</button>
        {courseId ? (
          <>
            <button
              type="button"
              className="btn"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await sendTestAccessEmail(courseId);
                  toast(r.ok ? he.admin.settings.testSent : r.error, r.ok ? "ok" : "err");
                })
              }
            >
              {he.admin.settings.testEmail}
            </button>
            {source === "course" ? (
              <button
                type="button"
                className="btn ghost"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    await resetEmailTemplate(courseId);
                    location.reload();
                  })
                }
              >
                חזרה לברירת המחדל
              </button>
            ) : null}
          </>
        ) : null}
      </div>
    </form>
  );
}
