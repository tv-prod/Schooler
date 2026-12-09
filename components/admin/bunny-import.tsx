"use client";

import { Icon } from "@/components/ui/icon";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { importBunnyCollection, listBunnyCollections } from "@/app/(admin)/admin/courses/actions";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";
import { he } from "@/lib/i18n/he";

export function BunnyImportButton({ courseId }: { courseId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<{ guid: string; name: string; videoCount: number }[] | null>(null);
  const [configured, setConfigured] = useState(true);
  const [collection, setCollection] = useState("");
  const [title, setTitle] = useState("");
  const [pending, start] = useTransition();

  return (
    <>
      <button
        type="button"
        className="btn"
        onClick={() => {
          setOpen(true);
          start(async () => {
            const r = await listBunnyCollections();
            if (!r.ok) return toast(r.error, "err");
            setConfigured(r.data!.configured);
            setItems(r.data!.items);
          });
        }}
      >
        <Icon name="download" size={16} />
        {he.admin.courses.importBunny}
      </button>
      <Modal
        title={he.admin.courses.importBunny}
        open={open}
        onClose={() => setOpen(false)}
        footer={
          <>
            <button className="btn" onClick={() => setOpen(false)}>{he.common.cancel}</button>
            <button
              className="btn primary"
              disabled={pending || !collection || !title.trim()}
              onClick={() =>
                start(async () => {
                  const r = await importBunnyCollection(courseId, collection, title.trim());
                  if (!r.ok) return toast(r.error, "err");
                  toast(he.admin.courses.importDone(r.data!.count));
                  setOpen(false);
                  router.refresh();
                })
              }
            >
              {pending ? he.common.loading : he.common.create}
            </button>
          </>
        }
      >
        <p className="small mut">{he.admin.courses.importBunnyHelp}</p>
        {!configured ? <div className="banner warn">{he.admin.lesson.bunnyNotConfigured}</div> : null}
        <div className="field">
          <label className="label" htmlFor="bunny-col">{he.admin.courses.collection}</label>
          <select
            id="bunny-col"
            className="fld boxed"
            value={collection}
            onChange={(e) => {
              setCollection(e.target.value);
              const c = items?.find((i) => i.guid === e.target.value);
              if (c && !title) setTitle(c.name);
            }}
            disabled={!items?.length}
          >
            <option value="">{items === null ? he.common.loading : "—"}</option>
            {items?.map((c) => (
              <option key={c.guid} value={c.guid}>{c.name} ({c.videoCount})</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="bunny-title">{he.admin.courses.chapterTitle}</label>
          <input id="bunny-title" className="fld boxed" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
      </Modal>
    </>
  );
}
