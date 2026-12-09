"use client";

import {
  closestCorners,
  DndContext,
  type DragEndEvent,
  type DragOverEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Icon, type IconName } from "@/components/ui/icon";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import {
  addLesson,
  addModule,
  deleteLesson,
  deleteModule,
  renameLesson,
  renameModule,
  saveStructure,
  setLessonPreview,
} from "@/app/(admin)/admin/courses/actions";
import { toast } from "@/components/ui/toast";
import { he } from "@/lib/i18n/he";

export type BuilderLesson = { id: string; title: string; lessonType: string; isPreview: boolean; blocks: number };
export type BuilderChapter = { id: string; title: string; lessons: BuilderLesson[] };

const TYPE_ICON: Record<string, IconName> = {
  video: "video",
  audio: "audio",
  pdf: "file",
  embed: "link",
  quiz: "tasks",
  text: "text",
};

const mId = (id: string) => `m:${id}`;
const lId = (id: string) => `l:${id}`;
const dropId = (id: string) => `drop:${id}`;
const raw = (dndId: string) => dndId.slice(dndId.indexOf(":") + 1);

export function CourseBuilder({ courseId, initial }: { courseId: string; initial: BuilderChapter[] }) {
  const router = useRouter();
  const [chapters, setChapters] = useState(initial);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const [newChapter, setNewChapter] = useState("");
  const snapshot = useRef<BuilderChapter[]>(initial);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const lessonIndex = useMemo(() => {
    const map = new Map<string, string>(); // lessonId → chapterId
    for (const c of chapters) for (const l of c.lessons) map.set(l.id, c.id);
    return map;
  }, [chapters]);

  function persist(next: BuilderChapter[]) {
    startTransition(async () => {
      const r = await saveStructure(courseId, next.map((c) => ({ id: c.id, lessonIds: c.lessons.map((l) => l.id) })));
      if (!r.ok) {
        toast(r.error, "err");
        router.refresh();
      } else toast(he.common.saved);
    });
  }

  function findChapterOf(dndId: string) {
    if (dndId.startsWith("m:") || dndId.startsWith("drop:")) return raw(dndId);
    return lessonIndex.get(raw(dndId)) ?? null;
  }

  function onDragStart(e: DragStartEvent) {
    snapshot.current = chapters;
    setActiveId(String(e.active.id));
  }

  /** Moving a lesson into another chapter happens live while dragging. */
  function onDragOver(e: DragOverEvent) {
    const a = String(e.active.id);
    const o = e.over ? String(e.over.id) : null;
    if (!o || !a.startsWith("l:")) return;
    const from = findChapterOf(a);
    const to = findChapterOf(o);
    if (!from || !to || from === to) return;
    setChapters((prev) => {
      const src = prev.find((c) => c.id === from)!;
      const dst = prev.find((c) => c.id === to)!;
      const lesson = src.lessons.find((l) => l.id === raw(a));
      if (!lesson) return prev;
      const overIdx = o.startsWith("l:") ? dst.lessons.findIndex((l) => l.id === raw(o)) : dst.lessons.length;
      return prev.map((c) => {
        if (c.id === from) return { ...c, lessons: c.lessons.filter((l) => l.id !== lesson.id) };
        if (c.id === to) {
          const ls = [...c.lessons];
          ls.splice(overIdx < 0 ? ls.length : overIdx, 0, lesson);
          return { ...c, lessons: ls };
        }
        return c;
      });
    });
  }

  function onDragEnd(e: DragEndEvent) {
    setActiveId(null);
    const a = String(e.active.id);
    const o = e.over ? String(e.over.id) : null;
    if (!o) return persist(chapters);
    let next = chapters;
    if (a.startsWith("m:") && o.startsWith("m:") && a !== o) {
      const oldI = chapters.findIndex((c) => c.id === raw(a));
      const newI = chapters.findIndex((c) => c.id === raw(o));
      next = arrayMove(chapters, oldI, newI);
    } else if (a.startsWith("l:")) {
      const chapterId = findChapterOf(a);
      const overChapter = findChapterOf(o);
      if (chapterId && chapterId === overChapter && o.startsWith("l:")) {
        next = chapters.map((c) => {
          if (c.id !== chapterId) return c;
          const oldI = c.lessons.findIndex((l) => l.id === raw(a));
          const newI = c.lessons.findIndex((l) => l.id === raw(o));
          return { ...c, lessons: arrayMove(c.lessons, oldI, newI) };
        });
      }
    }
    setChapters(next);
    persist(next);
  }

  const activeLesson = activeId?.startsWith("l:") ? chapters.flatMap((c) => c.lessons).find((l) => l.id === raw(activeId)) : null;
  const activeChapter = activeId?.startsWith("m:") ? chapters.find((c) => c.id === raw(activeId)) : null;

  return (
    <div className="vstack lg">
      <p className="mut small">{he.admin.courses.dragHint}</p>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => {
          setActiveId(null);
          setChapters(snapshot.current);
        }}
        accessibility={{
          screenReaderInstructions: { draggable: "לגרירה: רווח או Enter, חיצים להזזה, רווח לשחרור, Escape לביטול." },
          announcements: {
            onDragStart: () => "הפריט נבחר לגרירה",
            onDragOver: () => "הפריט הוזז",
            onDragEnd: () => "הפריט שוחרר",
            onDragCancel: () => "הגרירה בוטלה",
          },
        }}
      >
        <SortableContext items={chapters.map((c) => mId(c.id))} strategy={verticalListSortingStrategy}>
          <div className="vstack">
            {chapters.map((c) => (
              <ChapterCard key={c.id} chapter={c} courseId={courseId} setChapters={setChapters} />
            ))}
          </div>
        </SortableContext>
        <DragOverlay>
          {activeLesson ? <LessonItemView lesson={activeLesson} courseId={courseId} overlay /> : null}
          {activeChapter ? (
            <div className="card bchap" style={{ borderColor: "var(--accent)", boxShadow: "var(--shadow-pop)" }}>
              <div className="bchap-h"><Icon name="grip" size={16} /><strong>{activeChapter.title}</strong></div>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      <form
        className="hstack"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!newChapter.trim()) return;
          const r = await addModule(courseId, newChapter.trim());
          if (!r.ok) return toast(r.error, "err");
          setChapters((cs) => [...cs, { id: r.data!.id, title: newChapter.trim(), lessons: [] }]);
          setNewChapter("");
        }}
      >
        <label className="sr" htmlFor="new-chapter">{he.admin.courses.chapterTitle}</label>
        <input id="new-chapter" className="fld boxed" style={{ maxWidth: 340 }} placeholder={he.admin.courses.chapterTitle} value={newChapter} onChange={(e) => setNewChapter(e.target.value)} />
        <button className="btn" type="submit"><Icon name="plus" size={16} />{he.admin.courses.addChapter}</button>
      </form>
    </div>
  );
}

function ChapterCard({
  chapter,
  courseId,
  setChapters,
}: {
  chapter: BuilderChapter;
  courseId: string;
  setChapters: React.Dispatch<React.SetStateAction<BuilderChapter[]>>;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: mId(chapter.id) });
  const { setNodeRef: setDropRef } = useDroppable({ id: dropId(chapter.id) });
  const [title, setTitle] = useState(chapter.title);
  const [newLesson, setNewLesson] = useState("");
  const [newType, setNewType] = useState("video");

  return (
    <section
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.45 : 1 }}
      className="card bchap"
      aria-label={chapter.title}
      data-testid="chapter"
    >
      <div className="bchap-h">
        <button type="button" className="grip" aria-label={`גרירת פרק ${chapter.title}`} {...attributes} {...listeners}>
          <Icon name="grip" size={16} />
        </button>
        <label className="sr" htmlFor={`ch-${chapter.id}`}>{he.admin.courses.chapterTitle}</label>
        <input
          id={`ch-${chapter.id}`}
          className="fld"
          style={{ fontWeight: 600 }}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={async () => {
            if (title.trim() && title !== chapter.title) {
              const r = await renameModule(chapter.id, title.trim());
              if (r.ok) setChapters((cs) => cs.map((c) => (c.id === chapter.id ? { ...c, title: title.trim() } : c)));
              else toast(r.error, "err");
            }
          }}
        />
        <span className="small mut num">{he.admin.courses.lessons(chapter.lessons.length)}</span>
        <button
          type="button"
          className="btn ghost danger sm icon"
          aria-label={`${he.common.delete} ${chapter.title}`}
          onClick={async () => {
            if (!confirm(he.common.confirmDelete)) return;
            const r = await deleteModule(chapter.id);
            if (r.ok) setChapters((cs) => cs.filter((c) => c.id !== chapter.id));
            else toast(r.error, "err");
          }}
        >
          <Icon name="trash" size={16} />
        </button>
      </div>
      <div ref={setDropRef} className="blist">
        <SortableContext items={chapter.lessons.map((l) => lId(l.id))} strategy={verticalListSortingStrategy}>
          {chapter.lessons.length === 0 ? <p className="small mut2" style={{ padding: "8px 6px" }}>{he.admin.courses.emptyChapter}</p> : null}
          {chapter.lessons.map((l) => (
            <SortableLesson key={l.id} lesson={l} courseId={courseId} setChapters={setChapters} />
          ))}
        </SortableContext>
        <form
          className="hstack"
          style={{ paddingTop: 4 }}
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newLesson.trim()) return;
            const r = await addLesson(chapter.id, newLesson.trim(), newType as "video");
            if (!r.ok) return toast(r.error, "err");
            setChapters((cs) =>
              cs.map((c) =>
                c.id === chapter.id ? { ...c, lessons: [...c.lessons, { id: r.data!.id, title: newLesson.trim(), lessonType: newType, isPreview: false, blocks: 1 }] } : c,
              ),
            );
            setNewLesson("");
          }}
        >
          <label className="sr" htmlFor={`nl-${chapter.id}`}>{he.admin.courses.lessonTitle}</label>
          <input id={`nl-${chapter.id}`} className="fld boxed" style={{ flex: "1 1 200px", minHeight: 32 }} placeholder={he.admin.courses.lessonTitle} value={newLesson} onChange={(e) => setNewLesson(e.target.value)} />
          <label className="sr" htmlFor={`nt-${chapter.id}`}>{he.admin.lesson.type}</label>
          <select id={`nt-${chapter.id}`} className="fld boxed" style={{ width: 120, minHeight: 32 }} value={newType} onChange={(e) => setNewType(e.target.value)}>
            {["video", "audio", "pdf", "embed", "text"].map((t) => (
              <option key={t} value={t}>{he.learn.types[t]}</option>
            ))}
          </select>
          <button className="btn sm" type="submit"><Icon name="plus" size={16} />{he.admin.courses.addLesson}</button>
        </form>
      </div>
    </section>
  );
}

function SortableLesson({
  lesson,
  courseId,
  setChapters,
}: {
  lesson: BuilderLesson;
  courseId: string;
  setChapters: React.Dispatch<React.SetStateAction<BuilderChapter[]>>;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: lId(lesson.id) });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}>
      <LessonItemView lesson={lesson} courseId={courseId} dragging={isDragging} handleProps={{ ...attributes, ...listeners }} setChapters={setChapters} />
    </div>
  );
}

function LessonItemView({
  lesson,
  courseId,
  overlay,
  dragging,
  handleProps,
  setChapters,
}: {
  lesson: BuilderLesson;
  courseId: string;
  overlay?: boolean;
  dragging?: boolean;
  handleProps?: Record<string, unknown>;
  setChapters?: React.Dispatch<React.SetStateAction<BuilderChapter[]>>;
}) {
  const typeIcon = TYPE_ICON[lesson.lessonType] ?? "video";
  const [title, setTitle] = useState(lesson.title);
  const update = (patch: Partial<BuilderLesson>) =>
    setChapters?.((cs) => cs.map((c) => ({ ...c, lessons: c.lessons.map((l) => (l.id === lesson.id ? { ...l, ...patch } : l)) })));
  return (
    <div className={`bitem${overlay ? " overlay-item" : ""}`} data-dragging={dragging} data-testid="lesson-item">
      <button type="button" className="grip" aria-label={`גרירת שיעור ${lesson.title}`} {...handleProps}>
        <Icon name="grip" size={16} />
      </button>
      <Icon name={typeIcon} size={16} />
      <label className="sr" htmlFor={`ls-${lesson.id}`}>{he.admin.courses.lessonTitle}</label>
      <input
        id={`ls-${lesson.id}`}
        className="fld"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={async () => {
          if (title.trim() && title !== lesson.title) {
            const r = await renameLesson(lesson.id, title.trim());
            if (r.ok) update({ title: title.trim() });
            else toast(r.error, "err");
          }
        }}
      />
      {lesson.isPreview ? <span className="tag wait">{he.learn.preview}</span> : null}
      <span className="small mut2 num" title={he.admin.lesson.blocks}>{lesson.blocks}</span>
      <button
        type="button"
        className="btn ghost sm icon"
        aria-pressed={lesson.isPreview}
        aria-label={he.admin.lesson.preview}
        title={he.admin.lesson.preview}
        onClick={async () => {
          const r = await setLessonPreview(lesson.id, !lesson.isPreview);
          if (r.ok) update({ isPreview: !lesson.isPreview });
        }}
      >
        {lesson.isPreview ? <Icon name="eye" size={16} /> : <Icon name="eyeOff" size={16} />}
      </button>
      <Link href={`/admin/courses/${courseId}/lessons/${lesson.id}`} className="btn sm" aria-label={`${he.common.edit} ${lesson.title}`}>
        <Icon name="pencil" size={16} />
        <span className="hide-sm">{he.common.edit}</span>
      </Link>
      <button
        type="button"
        className="btn ghost danger sm icon"
        aria-label={`${he.common.delete} ${lesson.title}`}
        onClick={async () => {
          if (!confirm(he.common.confirmDelete)) return;
          const r = await deleteLesson(lesson.id);
          if (r.ok) setChapters?.((cs) => cs.map((c) => ({ ...c, lessons: c.lessons.filter((l) => l.id !== lesson.id) })));
          else toast(r.error, "err");
        }}
      >
        <Icon name="trash" size={16} />
      </button>
    </div>
  );
}
