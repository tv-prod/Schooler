"use client";

import { useEffect, useRef, useState } from "react";
import { sendProgress } from "@/components/learn/progress-client";
import { VIDEO_COMPLETE_PERCENT } from "@/lib/progress-rules";

/**
 * Bunny Stream player (signed embed URL, created server-side after the access check).
 * Progress is read through the player.js postMessage protocol that the Bunny player implements;
 * the lesson completes at 85% watched. A moving watermark (the student's email) sits on top.
 */
export function VideoBlock({ src, lessonId, watermark, track }: { src: string; lessonId: string; watermark: string; track: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const state = useRef({ max: 0, position: 0, lastSent: 0, sentComplete: false, duration: 0 });
  const origin = new URL(src).origin;

  useEffect(() => {
    if (!track) return;
    const post = (msg: Record<string, unknown>) => frame.current?.contentWindow?.postMessage(JSON.stringify({ context: "player.js", version: "0.0.11", ...msg }), origin);
    const subscribe = () => {
      post({ method: "addEventListener", value: "timeupdate" });
      post({ method: "addEventListener", value: "ended" });
    };
    const flush = (beacon = false) => {
      const s = state.current;
      if (!s.duration) return;
      void sendProgress(lessonId, { type: "video", percent: s.max, position: s.position }, { beacon });
      s.lastSent = Date.now();
    };
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== origin || e.source !== frame.current?.contentWindow) return;
      let data: { context?: string; event?: string; value?: { seconds?: number; duration?: number } };
      try {
        data = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      if (data?.context !== "player.js") return;
      const s = state.current;
      if (data.event === "ready") subscribe();
      if (data.event === "timeupdate" && data.value?.duration) {
        s.duration = data.value.duration;
        s.position = data.value.seconds ?? 0;
        s.max = Math.max(s.max, Math.min(100, ((data.value.seconds ?? 0) / data.value.duration) * 100));
        if (!s.sentComplete && s.max >= VIDEO_COMPLETE_PERCENT) {
          s.sentComplete = true;
          flush();
        } else if (Date.now() - s.lastSent > 15000) flush();
      }
      if (data.event === "ended") {
        s.max = 100;
        flush();
      }
    };
    window.addEventListener("message", onMsg);
    const onHide = () => flush(true);
    window.addEventListener("pagehide", onHide);
    const t = setTimeout(subscribe, 1500); // in case "ready" fired before we listened
    return () => {
      window.removeEventListener("message", onMsg);
      window.removeEventListener("pagehide", onHide);
      clearTimeout(t);
      flush(true);
    };
  }, [lessonId, origin, track]);

  return (
    <div className="vbox">
      <iframe
        ref={frame}
        src={src}
        title="video"
        loading="lazy"
        allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="origin"
      />
      <Watermark text={watermark} />
    </div>
  );
}

/** Semi-transparent identifying text that changes corner every ~20s. */
export function Watermark({ text }: { text: string }) {
  const spots = [
    { top: "8%", left: "6%" },
    { top: "8%", left: "62%" },
    { top: "78%", left: "6%" },
    { top: "78%", left: "58%" },
    { top: "44%", left: "34%" },
  ];
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((v) => (v + 1 + Math.floor(Math.random() * 3)) % spots.length), 20000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="wm" aria-hidden style={spots[i]}>
      {text}
    </div>
  );
}
