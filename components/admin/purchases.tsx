"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { retryWebhookEvent } from "@/app/(admin)/admin/purchases/actions";
import { addProductMapping, deleteProductMapping } from "@/app/(admin)/admin/courses/actions";
import { Icon } from "@/components/ui/icon";
import { toast } from "@/components/ui/toast";
import { he } from "@/lib/i18n/he";

export function RetryButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className="btn sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await retryWebhookEvent(id);
          toast(r.message, r.ok ? "ok" : "err");
          router.refresh();
        })
      }
    >
      <Icon name="refresh" size={14} />
      {he.admin.purchases.retry}
    </button>
  );
}

export function CopyField({ value, label }: { value: string; label: string }) {
  return (
    <div className="codebox">
      <code aria-label={label}>{value}</code>
      <button
        type="button"
        className="btn ghost sm icon"
        aria-label={`${he.common.copy} ${label}`}
        onClick={async () => {
          await navigator.clipboard.writeText(value).catch(() => undefined);
          toast(he.common.copied);
        }}
      >
        <Icon name="copy" size={14} />
      </button>
    </div>
  );
}

export function MappingForm({ courses }: { courses: { id: string; title: string }[] }) {
  const router = useRouter();
  const [provider, setProvider] = useState("greeninvoice");
  const [product, setProduct] = useState("");
  const [courseId, setCourseId] = useState(courses[0]?.id ?? "");
  const [pending, start] = useTransition();
  return (
    <form
      className="hstack"
      style={{ alignItems: "flex-end" }}
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await addProductMapping({ provider, externalProductId: product, courseId });
          if (!r.ok) return toast(r.error, "err");
          toast(he.common.saved);
          setProduct("");
          router.refresh();
        });
      }}
    >
      <div className="field" style={{ margin: 0, flex: "0 1 170px" }}>
        <label htmlFor="mp-provider">{he.admin.purchases.provider}</label>
        <input id="mp-provider" className="fld boxed" dir="ltr" value={provider} onChange={(e) => setProvider(e.target.value)} required pattern="[a-z0-9_-]+" />
      </div>
      <div className="field" style={{ margin: 0, flex: "1 1 200px" }}>
        <label htmlFor="mp-product">{he.admin.purchases.externalProduct}</label>
        <input id="mp-product" className="fld boxed" dir="ltr" value={product} onChange={(e) => setProduct(e.target.value)} required maxLength={200} />
      </div>
      <div className="field" style={{ margin: 0, flex: "1 1 220px" }}>
        <label htmlFor="mp-course">{he.admin.purchases.course}</label>
        <select id="mp-course" className="fld boxed" value={courseId} onChange={(e) => setCourseId(e.target.value)} required>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>{c.title}</option>
          ))}
        </select>
      </div>
      <button className="btn primary" disabled={pending || !product || !courseId}>
        <Icon name="plus" size={16} />
        {he.admin.purchases.addMapping}
      </button>
    </form>
  );
}

export function DeleteMappingButton({ id, label }: { id: string; label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className="btn ghost danger sm icon"
      aria-label={`${he.common.delete} ${label}`}
      disabled={pending}
      onClick={() => {
        if (!confirm(he.common.confirmDelete)) return;
        start(async () => {
          const r = await deleteProductMapping(id);
          if (!r.ok) toast(r.error, "err");
          router.refresh();
        });
      }}
    >
      <Icon name="trash" size={14} />
    </button>
  );
}
