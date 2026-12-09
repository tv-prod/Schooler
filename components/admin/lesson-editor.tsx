"use client";

import { closestCenter, DndContext, type DragEndEvent, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Icon, type IconName } from "@/components/ui/icon";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  addAttachment,
  addBlock,
  createBunnyUpload,
  deleteAttachment,
  deleteBlock,
  listBunnyVideos,
  type PickerVideo,
  refreshBunnyStatus,
  reorderBlocks,
  updateBlock,
  updateLesson,
} from "@/app/(admin)/admin/courses/actions";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";
import { fmtBytes } from "@/lib/format";
import { he } from "@/lib/i18n/he";
import { uploadFile } from "@/lib/upload-client";

export type EditorBlock = {
  id: string;
  type: "video" | "text" | "pdf" | "audio" | "embed" | "image";
  bunnyVideoId: string | null;
  bunnyStatus: string | null;
  fileUrl: string | null;
  fileName: string | null;
  content: string | null;
  durationSeconds: number | null;
};
export type EditorLesson = {
  id: string;
  title: string;
  lessonType: "video" | "audio" | "pdf" | "embed" | "quiz" | "text";
  isPreview: boolean;
  dripType: "none" | "days_after_join" | "fixed_date";
  dripValue: string | null;
};
export type EditorAttachment = { id: string; name: string; sizeBytes: number | null };

const BLOCK_ICON = { video: "video", text: "text", pdf: "file", audio: "audio", embed: "link", image: "image" } as const satisfies Record<string, IconName>;
const FILE_ACCEPT: Record<string, string> = { pdf: "application/pdf", audio: "audio/*", image: "image/*" };

export function LessonEditor({
  lesson,
  blocks: initialBlocks,
  attachments,
  bunnyReady,
}: {
  lesson: EditorLesson;
  blocks: EditorBlock[];
  attachments: EditorAttachment[];
  bunnyReady: boolean;
}) {
  const router = useRouter();
  const [blocks, setBlocks] = useState(initialBlocks);
  // Server refreshes send new blocks: reset local order (React's "adjust state on prop change" pattern).
  const [prevInitial, setPrevInitial] = useState(initialBlocks);
  if (prevInitial !== initialBlocks) {
    setPrevInitial(initialBlocks);
    setBlocks(initialBlocks);
  }
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  async function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const oldI = blocks.findIndex((b) => b.id === e.active.id);
    const newI = blocks.findIndex((b) => b.id === e.over!.id);
    const next = arrayMove(blocks, oldI, newI);
    setBlocks(next);
    const r = await reorderBlocks(lesson.id, next.map((b) => b.id));
    if (!r.ok) {
      toast(r.error, "err");
      router.refresh();
    }
  }

  return (
    <div className="vstack lg" style={{ maxWidth: 860 }}>
      <LessonSettings lesson={lesson} />

      <section className="vstack">
        <div className="hstack between">
          <div>
            <h2>{he.admin.lesson.blocks}</h2>
            <p className="small mut">{he.admin.lesson.blocksHelp}</p>
          </div>
        </div>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={blocks.map((b) => b.id)} strategy={verticalListSortingStrategy}>
            {blocks.map((b, i) => (
              <SortableBlock key={b.id} block={b} index={i} bunnyReady={bunnyReady} lessonTitle={lesson.title} />
            ))}
          </SortableContext>
        </DndContext>
        <div className="hstack" role="group" aria-label={he.admin.lesson.addBlock}>
          <span className="small mut">{he.admin.lesson.addBlock}:</span>
          {(Object.keys(BLOCK_ICON) as EditorBlock["type"][]).map((t) => {
            return (
              <button
                key={t}
                type="button"
                className="btn sm"
                onClick={async () => {
                  const r = await addBlock(lesson.id, t);
                  if (!r.ok) return toast(r.error, "err");
                  router.refresh();
                }}
              >
                <Icon name={BLOCK_ICON[t]} size={16} />
                {he.admin.lesson.blockTypes[t]}
              </button>
            );
          })}
        </div>
      </section>

      <Attachments lessonId={lesson.id} items={attachments} />
    </div>
  );
}

function LessonSettings({ lesson }: { lesson: EditorLesson }) {
  const [v, setV] = useState(lesson);
  const [pending, start] = useTransition();
  return (
    <form
      className="card pad vstack"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await updateLesson(lesson.id, { title: v.title, lessonType: v.lessonType, isPreview: v.isPreview, dripType: v.dripType, dripValue: v.dripValue });
          toast(r.ok ? he.common.saved : r.error, r.ok ? "ok" : "err");
        });
      }}
    >
      <div className="two">
        <div className="field">
          <label className="label" htmlFor="l-title">{he.admin.courses.lessonTitle}</label>
          <input id="l-title" className="fld boxed" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} required maxLength={200} />
        </div>
        <div className="field">
          <label className="label" htmlFor="l-type">{he.admin.lesson.type}</label>
          <select id="l-type" className="fld boxed" value={v.lessonType} onChange={(e) => setV({ ...v, lessonType: e.target.value as EditorLesson["lessonType"] })}>
            {["video", "audio", "pdf", "embed", "text"].map((t) => (
              <option key={t} value={t}>{he.learn.types[t]}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="l-drip">פתיחה מתוזמנת (Drip)</label>
          <select id="l-drip" className="fld boxed" value={v.dripType} onChange={(e) => setV({ ...v, dripType: e.target.value as EditorLesson["dripType"], dripValue: null })}>
            <option value="none">פתוח מיד</option>
            <option value="days_after_join">X ימים אחרי ההצטרפות</option>
            <option value="fixed_date">בתאריך קבוע</option>
          </select>
        </div>
        {v.dripType !== "none" ? (
          <div className="field">
            <label className="label" htmlFor="l-drip-v">{v.dripType === "fixed_date" ? "תאריך" : "ימים"}</label>
            <input
              id="l-drip-v"
              className="fld boxed"
              type={v.dripType === "fixed_date" ? "date" : "number"}
              min={1}
              value={v.dripValue ?? ""}
              onChange={(e) => setV({ ...v, dripValue: e.target.value })}
            />
          </div>
        ) : null}
      </div>
      <label className="check">
        <input type="checkbox" className="cb" checked={v.isPreview} onChange={(e) => setV({ ...v, isPreview: e.target.checked })} />
        {he.admin.lesson.preview}
      </label>
      <div><button className="btn primary" disabled={pending}>{he.common.save}</button></div>
    </form>
  );
}

function SortableBlock({ block, index, bunnyReady, lessonTitle }: { block: EditorBlock; index: number; bunnyReady: boolean; lessonTitle: string }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: block.id });
  const router = useRouter();
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 }} className="card lblock" data-testid="block" data-type={block.type}>
      <div className="lblock-h">
        <button type="button" className="grip" aria-label={`גרירת בלוק ${index + 1}`} {...attributes} {...listeners}>
          <Icon name="grip" size={16} />
        </button>
        <Icon name={BLOCK_ICON[block.type]} size={16} />
        <strong>{he.admin.lesson.blockTypes[block.type]}</strong>
        <span className="small mut2 num">#{index + 1}</span>
        <span style={{ flex: 1 }} />
        <button
          type="button"
          className="btn ghost danger sm icon"
          aria-label={`${he.common.delete} ${he.admin.lesson.blockTypes[block.type]} #${index + 1}`}
          onClick={async () => {
            if (!confirm(he.common.confirmDelete)) return;
            const r = await deleteBlock(block.id);
            if (!r.ok) return toast(r.error, "err");
            router.refresh();
          }}
        >
          <Icon name="trash" size={16} />
        </button>
      </div>
      {block.type === "video" ? <VideoBlockEditor block={block} bunnyReady={bunnyReady} lessonTitle={lessonTitle} /> : null}
      {block.type === "text" ? <TextBlockEditor block={block} /> : null}
      {block.type === "embed" ? <EmbedBlockEditor block={block} /> : null}
      {block.type === "pdf" || block.type === "audio" || block.type === "image" ? <FileBlockEditor block={block} /> : null}
    </div>
  );
}

function TextBlockEditor({ block }: { block: EditorBlock }) {
  const [text, setText] = useState(block.content ?? "");
  const [pending, start] = useTransition();
  const dirty = text !== (block.content ?? "");
  return (
    <div className="field">
      <label className="sr" htmlFor={`t-${block.id}`}>{he.admin.lesson.textContent}</label>
      <textarea id={`t-${block.id}`} className="fld boxed area" rows={6} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="hstack between">
        <span className="hint">{he.admin.lesson.textHelp}</span>
        <button
          type="button"
          className="btn sm primary"
          disabled={!dirty || pending}
          onClick={() =>
            start(async () => {
              const r = await updateBlock(block.id, { content: text });
              toast(r.ok ? he.common.saved : r.error, r.ok ? "ok" : "err");
            })
          }
        >
          {he.common.save}
        </button>
      </div>
    </div>
  );
}

function EmbedBlockEditor({ block }: { block: EditorBlock }) {
  const [url, setUrl] = useState(block.fileUrl ?? "");
  const [pending, start] = useTransition();
  return (
    <form
      className="hstack"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await updateBlock(block.id, { fileUrl: url.trim() || null });
          toast(r.ok ? he.common.saved : r.error, r.ok ? "ok" : "err");
        });
      }}
    >
      <label className="sr" htmlFor={`e-${block.id}`}>{he.admin.lesson.embedUrl}</label>
      <input id={`e-${block.id}`} className="fld boxed" style={{ flex: 1 }} dir="ltr" type="url" pattern="https://.*" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
      <button className="btn sm primary" disabled={pending}>{he.common.save}</button>
    </form>
  );
}

function FileBlockEditor({ block }: { block: EditorBlock }) {
  const router = useRouter();
  const [progress, setProgress] = useState<number | null>(null);
  return (
    <div className="hstack">
      {block.fileUrl ? (
        <a href={`/api/files/block/${block.id}`} target="_blank" rel="noreferrer" className="hstack small">
          <Icon name="paperclip" size={14} />
          {block.fileName ?? "file"}
        </a>
      ) : (
        <span className="small mut">—</span>
      )}
      <span style={{ flex: 1 }} />
      <label className="btn sm">
        <Icon name="upload" size={16} />
        {progress !== null ? he.admin.lesson.uploadProgress(progress) : he.admin.lesson.uploadFile}
        <input
          type="file"
          accept={FILE_ACCEPT[block.type]}
          className="sr"
          data-testid={`file-input-${block.type}`}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setProgress(0);
            try {
              const up = await uploadFile(f, `blocks/${block.id}`, setProgress);
              const r = await updateBlock(block.id, { fileUrl: up.ref, fileName: up.name });
              if (!r.ok) throw new Error(r.error);
              toast(he.common.saved);
              router.refresh();
            } catch (err) {
              toast((err as Error).message || he.common.error, "err");
            } finally {
              setProgress(null);
            }
          }}
        />
      </label>
    </div>
  );
}

function VideoBlockEditor({ block, bunnyReady, lessonTitle }: { block: EditorBlock; bunnyReady: boolean; lessonTitle: string }) {
  const router = useRouter();
  const [guid, setGuid] = useState(block.bunnyVideoId ?? "");
  const [status, setStatus] = useState(block.bunnyStatus);
  const [picker, setPicker] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [pending, start] = useTransition();

  const save = (id: string | null) =>
    start(async () => {
      const r = await updateBlock(block.id, { bunnyVideoId: id });
      if (!r.ok) return toast(r.error, "err");
      toast(he.common.saved);
      router.refresh();
    });

  async function upload(file: File) {
    const r = await createBunnyUpload(block.id, file.name.replace(/\.[^.]+$/, "") || lessonTitle);
    if (!r.ok) return toast(r.error, "err");
    const { videoId, libraryId, signature, expiration } = r.data!;
    const tus = await import("tus-js-client");
    setProgress(0);
    await new Promise<void>((resolve) => {
      const up = new tus.Upload(file, {
        endpoint: "https://video.bunnycdn.com/tusupload",
        retryDelays: [0, 3000, 5000, 10000, 20000, 60000],
        headers: { AuthorizationSignature: signature, AuthorizationExpire: String(expiration), VideoId: videoId, LibraryId: libraryId },
        metadata: { filetype: file.type, title: file.name },
        onError: (err) => {
          toast(`Upload: ${err.message}`, "err");
          resolve();
        },
        onProgress: (sent, total) => setProgress(Math.round((sent / total) * 100)),
        onSuccess: () => {
          toast(he.admin.lesson.uploadDone);
          resolve();
        },
      });
      up.findPreviousUploads().then((prev) => {
        if (prev.length) up.resumeFromPreviousUpload(prev[0]);
        up.start();
      });
    });
    setProgress(null);
    setGuid(videoId);
    setStatus("processing");
    router.refresh();
  }

  return (
    <div className="vstack">
      {!bunnyReady ? <div className="banner warn small">{he.admin.lesson.bunnyNotConfigured}</div> : null}
      <form
        className="hstack"
        onSubmit={(e) => {
          e.preventDefault();
          save(guid.trim() || null);
        }}
      >
        <label className="sr" htmlFor={`g-${block.id}`}>{he.admin.lesson.videoGuid}</label>
        <input id={`g-${block.id}`} className="fld boxed" dir="ltr" style={{ flex: "1 1 280px", fontFamily: "ui-monospace, monospace", fontSize: 13 }} placeholder={he.admin.lesson.videoGuid} value={guid} onChange={(e) => setGuid(e.target.value)} />
        <button className="btn sm" disabled={pending || guid === (block.bunnyVideoId ?? "")}>{he.common.save}</button>
      </form>
      <div className="hstack">
        <button type="button" className="btn sm" onClick={() => setPicker(true)} disabled={!bunnyReady}>
          <Icon name="library" size={16} />
          {he.admin.lesson.pickVideo}
        </button>
        <label className="btn sm" aria-disabled={!bunnyReady}>
          <Icon name="upload" size={16} />
          {progress !== null ? he.admin.lesson.uploadProgress(progress) : he.admin.lesson.uploadVideo}
          <input type="file" accept="video/*" className="sr" disabled={!bunnyReady || progress !== null} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        </label>
        {block.bunnyVideoId ? (
          <>
            <span className={`tag ${status === "ready" ? "ok" : status === "failed" ? "err" : "wait"}`}>
              {he.admin.lesson.bunnyStatus}: {he.admin.lesson.status[status ?? "processing"] ?? status}
            </span>
            <button
              type="button"
              className="btn ghost sm icon"
              aria-label={he.admin.lesson.refreshStatus}
              title={he.admin.lesson.refreshStatus}
              onClick={async () => {
                const r = await refreshBunnyStatus(block.id);
                if (r.ok) setStatus(r.data!.status);
                else toast(r.error, "err");
              }}
            >
              <Icon name="refresh" size={16} />
            </button>
          </>
        ) : null}
      </div>
      <VideoPicker
        open={picker}
        onClose={() => setPicker(false)}
        onPick={(v) => {
          setPicker(false);
          setGuid(v.guid);
          save(v.guid);
        }}
      />
    </div>
  );
}

function VideoPicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (v: PickerVideo) => void }) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<PickerVideo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(async () => {
      const r = await listBunnyVideos(q);
      if (!r.ok) return setError(r.error);
      setError(null);
      setItems(r.data!.items);
    }, 250);
    return () => clearTimeout(t);
  }, [q, open]);
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  return (
    <Modal title={he.admin.lesson.pickVideo} open={open} onClose={onClose}>
      <label className="sr" htmlFor="vp-q">{he.admin.lesson.search}</label>
      <input id="vp-q" className="fld boxed" placeholder={he.admin.lesson.search} value={q} onChange={(e) => setQ(e.target.value)} />
      {error ? <div className="banner err">{error}</div> : null}
      <div className="picks">
        {items === null ? <p className="mut small">{he.common.loading}</p> : null}
        {items?.length === 0 ? <p className="mut small">{he.admin.lesson.noVideos}</p> : null}
        {items?.map((v) => (
          <div key={v.guid} className="pick">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {v.thumb ? <img src={v.thumb} alt="" loading="lazy" /> : <span style={{ width: 80 }} />}
            <div className="grow">
              <div className="ell">{v.title}</div>
              <div className="small mut num">{fmt(v.length)} · {he.admin.lesson.status[v.status]}</div>
            </div>
            <button type="button" className="btn sm" onClick={() => onPick(v)}>{he.admin.lesson.choose}</button>
          </div>
        ))}
      </div>
    </Modal>
  );
}

function Attachments({ lessonId, items }: { lessonId: string; items: EditorAttachment[] }) {
  const router = useRouter();
  const [progress, setProgress] = useState<number | null>(null);
  return (
    <section className="card">
      <div className="card-h">
        <h2>{he.admin.lesson.attachments}</h2>
        <label className="btn sm">
          <Icon name="paperclip" size={16} />
          {progress !== null ? he.admin.lesson.uploadProgress(progress) : he.admin.lesson.addAttachment}
          <input
            type="file"
            className="sr"
            data-testid="attachment-input"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setProgress(0);
              try {
                const up = await uploadFile(f, `attachments/${lessonId}`, setProgress);
                const r = await addAttachment(lessonId, { ref: up.ref, name: up.name, mime: up.mime, size: up.size });
                if (!r.ok) throw new Error(r.error);
                router.refresh();
              } catch (err) {
                toast((err as Error).message || he.common.error, "err");
              } finally {
                setProgress(null);
                e.target.value = "";
              }
            }}
          />
        </label>
      </div>
      {items.length === 0 ? (
        <p className="empty">{he.admin.lesson.noAttachments}</p>
      ) : (
        <ul style={{ listStyle: "none", margin: 0, padding: 8 }}>
          {items.map((a) => (
            <li key={a.id} className="hstack" style={{ padding: "6px 8px" }}>
              <Icon name="paperclip" size={15} />
              <a href={`/api/files/attachment/${a.id}`} target="_blank" rel="noreferrer" className="grow ell">{a.name}</a>
              <span className="small mut num">{fmtBytes(a.sizeBytes)}</span>
              <button
                type="button"
                className="btn ghost danger sm icon"
                aria-label={`${he.common.delete} ${a.name}`}
                onClick={async () => {
                  if (!confirm(he.common.confirmDelete)) return;
                  const r = await deleteAttachment(a.id);
                  if (!r.ok) return toast(r.error, "err");
                  router.refresh();
                }}
              >
                <Icon name="trash" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
