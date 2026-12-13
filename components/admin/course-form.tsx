"use client";

import { useActionState, useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "@/components/ui/toast";
import type { ActionResult } from "@/app/(admin)/admin/courses/actions";
import { CoverPicker } from "@/components/admin/cover-picker";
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

const noSubscribe = () => () => {};
/** The site's own address (e.g. https://courses.example.com), read in the browser. */
function useOrigin() {
  return useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
}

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
  const origin = useOrigin();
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
          <span className="hint" data-testid="slug-preview">
            {he.admin.courses.slugPreview}{" "}
            <bdi dir="ltr" className="ltr">
              {origin}/learn/<b style={{ color: "var(--tx)" }}>{slug || "…"}</b>
            </bdi>
          </span>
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
      <CoverPicker initialUrl={v.coverUrl} isNew={!courseId} onBusyChange={setUploading} />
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
        <button className="btn primary" disabled={pending || uploading}>{pending ? he.common.loading : submitLabel}</button>
      </div>
    </form>
  );
}
