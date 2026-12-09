import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { lessonBlocks } from "@/db/schema";
import { BUNNY_GUID_RE, bunnyConfigured, getVideo, mapVideoStatus } from "@/lib/bunny";
import { safeEqual } from "@/lib/crypto";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

const body = z.object({ VideoLibraryId: z.union([z.number(), z.string()]), VideoGuid: z.string(), Status: z.number().int() });

/**
 * Bunny Stream "video status" webhook → updates lesson_blocks.bunny_status.
 * Auth: ?secret=BUNNY_WEBHOOK_SECRET (constant-time). The status in the body is not trusted when the
 * API key is configured — we re-read the video from the Bunny API.
 */
export async function POST(req: Request) {
  const secret = env.bunny().webhookSecret;
  const given = new URL(req.url).searchParams.get("secret") ?? "";
  if (!secret || !safeEqual(given, secret)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !BUNNY_GUID_RE.test(parsed.data.VideoGuid)) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  if (String(parsed.data.VideoLibraryId) !== env.bunny().libraryId) return NextResponse.json({ ok: true, ignored: "library" });

  let status = mapVideoStatus(parsed.data.Status);
  let duration: number | null = null;
  if (bunnyConfigured()) {
    try {
      const v = await getVideo(parsed.data.VideoGuid);
      status = mapVideoStatus(v.status);
      duration = v.length || null;
    } catch {
      /* keep the body status if the API is unreachable */
    }
  }
  const updated = await db
    .update(lessonBlocks)
    .set({ bunnyStatus: status, ...(duration ? { durationSeconds: duration } : {}) })
    .where(eq(lessonBlocks.bunnyVideoId, parsed.data.VideoGuid))
    .returning({ id: lessonBlocks.id });
  return NextResponse.json({ ok: true, updated: updated.length });
}
