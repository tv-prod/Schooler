"use client";

import { useActionState, useEffect, useState } from "react";
import { toast } from "@/components/ui/toast";
import type { ActionResult } from "@/app/(admin)/admin/courses/actions";
import { uploadFile } from "@/lib/upload-client";
import { he } from "@/lib/i18n/he";

type CourseValues = {
  title: string;
  slug: string;
  subtitle: string | null;
  description: string | null;
  coverUrl: string | null;
  status: "draft" | "published";
  accessDurationDays: number | null;
  defaultDeviceLimit: number;
  defaultIpLimit: number;
};

const EMPTY: CourseValues = { title: "", slug: "", subtitle: "", description: "", coverUrl: "", status: "draft", accessDurationDays: null, defaultDeviceLimit: 3, defaultIpLimit: 5 };

function slugify(s: string) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

export function CourseForm({
  action,
  initial,
  courseId,
  submitLabel,
}: {
  action: (prev: ActionResult | null, fd: FormData) => Promise<ActionResult>;
  initial?: CourseValues;
  courseId?: string;
  submitLabel: string;
}) {
  const v = initial ?? EMPTY;
  const [state, formAction, pending] = useActionState(action, null);
  const [slug, setSlug] = useState(v.slug);
  const [cover, setCover] = useState(v.coverUrl ?? "");
  const [uploading, setUploading] = useState(false);
  useEffect(() => {
    if (state?.ok) toast(he.common.saved);
  }, [state]);

  return (
    <form action={formAction} className="card pad vstack lg" style={{ maxWidth: 760 }}>
      {state && !state.ok ? <div className="banner err" role="alert">{state.error}</div> : null}
      <div className="two">
        <div className="field">
          <label className="label" htmlFor="title">{he.admin.courses.courseTitle}</label>
          <input id="title" name="title" className="fld boxed" required maxLength={200} defaultValue={v.title}
            onBlur={(e) => !slug && setSlug(slugify(e.target.value))} />
        </div>
        <div className="field">
          <label className="label" htmlFor="slug">{he.admin.courses.slug}</label>
          <input id="slug" name="slug" className="fld boxed" dir="ltr" required pattern="[a-z0-9]+(-[a-z0-9]+)*" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} />
          <span className="hint">{he.admin.courses.slugHelp}</span>
        </div>
      </div>
      <div className="field">
        <label className="label" htmlFor="subtitle">{he.admin.courses.subtitle}</label>
        <input id="subtitle" name="subtitle" className="fld boxed" maxLength={300} defaultValue={v.subtitle ?? ""} />
      </div>
      <div className="field">
        <label className="label" htmlFor="description">{he.admin.courses.description}</label>
        <textarea id="description" name="description" className="fld boxed area" rows={6} defaultValue={v.description ?? ""} />
        <span className="hint">{he.admin.lesson.textHelp}</span>
      </div>
      <div className="field">
        <label className="label" htmlFor="coverUrl">{he.admin.courses.cover}</label>
        <div className="hstack">
          <input id="coverUrl" name="coverUrl" className="fld boxed grow" dir="ltr" placeholder="https://…" value={cover} onChange={(e) => setCover(e.target.value)} style={{ flex: 1 }} />
          {courseId ? (
            <label className="btn">
              {uploading ? he.common.loading : he.admin.lesson.uploadFile}
              <input
                type="file"
                accept="image/*"
                className="sr"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setUploading(true);
                  try {
                    const up = await uploadFile(f, `covers/${courseId}`);
                    const res = await fetch(`/api/admin/cover/${courseId}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ref: up.ref }) });
                    if (!res.ok) throw new Error();
                    setCover(`/api/files/cover/${courseId}?v=${Date.now()}`);
                  } catch {
                    toast(he.common.error, "err");
                  } finally {
                    setUploading(false);
                  }
                }}
              />
            </label>
          ) : null}
        </div>
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover} alt="" style={{ width: 240, aspectRatio: "16/9", objectFit: "cover", borderRadius: 10, border: "1px solid var(--line)" }} />
        ) : null}
      </div>
      <div className="two">
        <div className="field">
          <label className="label" htmlFor="status">{he.admin.courses.status}</label>
          <select id="status" name="status" className="fld boxed" defaultValue={v.status}>
            <option value="draft">{he.admin.courses.draft}</option>
            <option value="published">{he.admin.courses.published}</option>
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="accessDurationDays">{he.admin.courses.accessDuration}</label>
          <input id="accessDurationDays" name="accessDurationDays" type="number" min={1} className="fld boxed" defaultValue={v.accessDurationDays ?? ""} />
          <span className="hint">{he.admin.courses.accessDurationHelp}</span>
        </div>
        <div className="field">
          <label className="label" htmlFor="defaultDeviceLimit">{he.admin.courses.deviceLimit}</label>
          <input id="defaultDeviceLimit" name="defaultDeviceLimit" type="number" min={1} max={20} className="fld boxed" defaultValue={v.defaultDeviceLimit} />
        </div>
        <div className="field">
          <label className="label" htmlFor="defaultIpLimit">{he.admin.courses.ipLimit}</label>
          <input id="defaultIpLimit" name="defaultIpLimit" type="number" min={1} max={100} className="fld boxed" defaultValue={v.defaultIpLimit} />
        </div>
      </div>
      <div className="hstack">
        <button className="btn primary" disabled={pending}>{pending ? he.common.loading : submitLabel}</button>
      </div>
    </form>
  );
}
