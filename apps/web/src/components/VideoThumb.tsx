"use client";

import { Play } from "lucide-react";
import { useState } from "react";
import { formatVideoDuration, videoPreviewSrc } from "@/lib/media";

/**
 * Miniatura di un video nelle griglie "dal telefono" (computer e telefono):
 * triangolo play al centro e durata in basso a destra, come in chat
 * (docs/changelog/2026-12-16-durata-video-miniature.md). Va dentro un
 * contenitore con `position: relative` (`.handoff-thumb`, `.scatta-grid-item`).
 */
export function VideoThumb({ url, label }: { url: string; label: string }) {
  const [durata, setDurata] = useState<string | null>(null);
  return (
    <>
      <video
        src={videoPreviewSrc(url)}
        muted
        playsInline
        preload="metadata"
        aria-label={durata ? `${label}, ${durata}` : label}
        onLoadedMetadata={(event) =>
          setDurata(formatVideoDuration(event.currentTarget.duration))
        }
      />
      <span className="handoff-thumb-play" aria-hidden="true">
        <Play size={14} strokeWidth={2.5} fill="currentColor" />
      </span>
      {durata ? (
        <span className="media-duration" aria-hidden="true">
          {durata}
        </span>
      ) : null}
    </>
  );
}
