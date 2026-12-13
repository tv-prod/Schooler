import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { lessonBlocks } from "@/db/schema";
import { bunnyConfigured, getVideo, mapVideoStatus } from "@/lib/bunny";

/**
 * Keeps lesson_blocks.bunny_status in step with Bunny even when the Bunny webhook is not set up:
 * a video stuck on "processing" is re-read from the Bunny API (at most once a minute per video).
 */

type BlockLike = { id: string; type: string; bunnyVideoId: string | null; bunnyStatus: string | null; durationSeconds: number | null };

const lastChecked = new Map<string, number>();
const THROTTLE_MS = 60_000;

async function readStatus(videoId: string) {
  const v = await Promise.race([
    getVideo(videoId),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 4000)),
  ]);
  return { status: mapVideoStatus(v.status), length: v.length || null };
}

/** Re-reads the given blocks from Bunny and stores the result. Returns how many changed. */
export async function syncVideoStatuses(blocks: BlockLike[]): Promise<number> {
  if (!bunnyConfigured()) return 0;
  let changed = 0;
  const queue = blocks.filter((b) => b.type === "video" && b.bunnyVideoId);
  const worker = async () => {
    for (let b = queue.shift(); b; b = queue.shift()) {
      try {
        const r = await readStatus(b.bunnyVideoId!);
        lastChecked.set(b.id, Date.now());
        if (r.status !== b.bunnyStatus || (r.length && r.length !== b.durationSeconds)) {
          await db
            .update(lessonBlocks)
            .set({ bunnyStatus: r.status, ...(r.length ? { durationSeconds: r.length } : {}) })
            .where(eq(lessonBlocks.id, b.id));
          b.bunnyStatus = r.status;
          if (r.length) b.durationSeconds = r.length;
          changed++;
        }
      } catch {
        /* Bunny unreachable: keep what we have */
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker));
  return changed;
}

/** For the lesson page: refresh only videos that are not ready yet, throttled per block. Mutates `blocks`. */
export async function healPendingVideos(blocks: BlockLike[]) {
  const now = Date.now();
  const due = blocks.filter(
    (b) => b.type === "video" && b.bunnyVideoId && b.bunnyStatus !== "ready" && now - (lastChecked.get(b.id) ?? 0) > THROTTLE_MS,
  );
  if (due.length) await syncVideoStatuses(due);
}

export async function syncVideoStatusesById(ids: string[]) {
  if (!ids.length) return 0;
  const rows = await db.select().from(lessonBlocks).where(inArray(lessonBlocks.id, ids));
  return syncVideoStatuses(rows);
}
