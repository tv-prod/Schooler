"use client";

import { useEffect, useRef, useState } from "react";
import { discardCoverUpload } from "@/app/(admin)/admin/courses/actions";
import { Icon } from "@/components/ui/icon";
import { ProgressBar } from "@/components/ui/progress";
import { uploadFile } from "@/lib/upload-client";
import { he } from "@/lib/i18n/he";

const t = he.admin.courses;
const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_BYTES = 10 * 1024 * 1024;

/**
 * Course cover: pick a file (computer, or the phone's photo gallery / camera via accept="image/*"),
 * or drag one in. The image is uploaded to private storage right away; the course form then saves it
 * through the hidden `coverRef` / `coverRemove` fields.
 */
export function CoverPicker({ initialUrl, isNew, onBusyChange }: { initialUrl: string | null; isNew: boolean; onBusyChange?: (busy: boolean) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [saved] = useState(initialUrl); // the cover currently stored on the course
  const [preview, setPreview] = useState<string | null>(initialUrl);
  const [pendingRef, setPendingRef] = useState<string | null>(null); // uploaded, not saved yet
  const [removed, setRemoved] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const objectUrl = useRef<string | null>(null);

  useEffect(() => () => {
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
  }, []);

  function setLocalPreview(file: File | null) {
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = file ? URL.createObjectURL(file) : null;
    return objectUrl.current;
  }

  function dropPending() {
    if (pendingRef) void discardCoverUpload(pendingRef);
    setPendingRef(null);
  }

  async function take(file: File | undefined) {
    setError(null);
    if (!file) return;
    if (!TYPES.includes(file.type)) return setError(t.coverBadType);
    if (file.size > MAX_BYTES) return setError(t.coverTooBig);
    const before = { preview, pendingRef, removed };
    dropPending();
    setPreview(setLocalPreview(file));
    setRemoved(false);
    setProgress(0);
    onBusyChange?.(true);
    try {
      const up = await uploadFile(file, "covers", (p) => setProgress(p));
      setPendingRef(up.ref);
    } catch {
      setError(t.coverUploadFailed);
      setPreview(before.removed ? null : saved);
      setLocalPreview(null);
      setRemoved(before.removed);
    } finally {
      setProgress(null);
      onBusyChange?.(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function remove() {
    setError(null);
    dropPending();
    setLocalPreview(null);
    setPreview(null);
    setRemoved(!!saved);
  }

  function undoRemove() {
    setRemoved(false);
    setPreview(saved);
  }

  const uploading = progress !== null;
  const fileInput = (label: string) => (
    <input
      ref={inputRef}
      id="cover-file"
      type="file"
      accept="image/*"
      className="sr"
      disabled={uploading}
      onChange={(e) => take(e.target.files?.[0])}
      aria-label={label}
      aria-describedby="cover-hint"
    />
  );

  return (
    <div className="field">
      <span className="label">{t.cover}</span>
      <input type="hidden" name="coverRef" value={pendingRef ?? ""} />
      <input type="hidden" name="coverRemove" value={removed ? "1" : ""} />

      <div
        className={`cover-pick${dragging ? " drag" : ""}${preview ? " has" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void take(e.dataTransfer.files?.[0]);
        }}
      >
        {preview ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="cover-prev" src={preview} alt={t.coverAlt} />
            <div className="cover-side">
              <div className="hstack" style={{ gap: 8, flexWrap: "wrap" }}>
                <label className={`btn sm${uploading ? " disabled" : ""}`}>
                  <Icon name="refresh" size={15} />
                  {t.coverReplace}
                  {fileInput(`${t.coverReplace} (${t.cover})`)}
                </label>
                <button type="button" className="btn sm ghost danger" onClick={remove} disabled={uploading}>
                  <Icon name="trash" size={15} />
                  {t.coverRemove}
                </button>
              </div>
              <p className="small mut" id="cover-hint" style={{ margin: 0 }}>{t.coverHint} <bdi dir="ltr">{t.coverFormats}</bdi></p>
            </div>
          </>
        ) : (
          <label className="cover-empty">
            <span className="cover-ic" aria-hidden="true">
              <Icon name="image" size={26} />
            </span>
            <span className="cover-t">{t.coverDrop}</span>
            <span className="btn primary sm" aria-hidden="true">
              <Icon name="upload" size={15} />
              {t.coverPick}
            </span>
            <span className="small mut" id="cover-hint">{t.coverHint} <bdi dir="ltr">{t.coverFormats}</bdi></span>
            {fileInput(`${t.coverPick} (${t.cover})`)}
          </label>
        )}
      </div>

      <div aria-live="polite">
        {uploading ? (
          <div className="vstack" style={{ gap: 6, maxWidth: 420 }}>
            <span className="small mut">{t.coverUploading} <span className="num">{progress}%</span></span>
            <ProgressBar percent={progress ?? 0} label={t.coverUploading} />
          </div>
        ) : pendingRef ? (
          <p className="small ok hstack" style={{ gap: 6, margin: 0 }}>
            <Icon name="checkCircle" size={15} />
            {isNew ? t.coverReadyNew : t.coverReady}
          </p>
        ) : removed ? (
          <p className="small warn hstack" style={{ gap: 6, margin: 0 }}>
            <Icon name="alert" size={15} />
            {t.coverWillRemove}
            <button type="button" className="link" onClick={undoRemove}>{t.coverUndo}</button>
          </p>
        ) : null}
        {error ? (
          <p className="small err hstack" role="alert" style={{ gap: 6, margin: 0 }}>
            <Icon name="alert" size={15} />
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
