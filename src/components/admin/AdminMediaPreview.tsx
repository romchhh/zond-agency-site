"use client";

import { useEffect, useRef } from "react";
import { useMediaVersion } from "@/components/MediaVersionProvider";
import { withMediaVersion } from "@/lib/media-version";

function resolveAdminMediaSrc(value: string): string {
  if (!value) return "";
  if (value.startsWith("http") || value.startsWith("/")) return value;
  if (value.startsWith("media/")) return `/assets/cases/${value.replace(/^media\//, "")}`;
  if (value.startsWith("assets/")) return `/${value}`;
  return value;
}

export function isAdminVideoSrc(value: string) {
  return /\.(mp4|webm)($|\?|#)/i.test(value);
}

export function isAdminGifSrc(value: string) {
  return /\.gif($|\?|#)/i.test(value);
}

type Props = {
  value: string;
  emptyLabel?: string;
};

/** Live preview for admin: videos/gifs play; src is cache-busted via media version. */
export function AdminMediaPreview({ value, emptyLabel = "Немає файлу" }: Props) {
  const version = useMediaVersion();
  const videoRef = useRef<HTMLVideoElement>(null);
  const resolved = value ? withMediaVersion(resolveAdminMediaSrc(value), version) : "";

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !resolved) return;
    video.muted = true;
    video.defaultMuted = true;
    video.loop = true;
    video.playsInline = true;
    const play = () => {
      video.muted = true;
      void video.play().catch(() => {});
    };
    play();
    video.addEventListener("loadeddata", play);
    video.addEventListener("canplay", play);
    return () => {
      video.removeEventListener("loadeddata", play);
      video.removeEventListener("canplay", play);
    };
  }, [resolved]);

  if (!value) return <span className="admin-muted">{emptyLabel}</span>;

  if (isAdminVideoSrc(value)) {
    return (
      <video
        key={resolved}
        ref={videoRef}
        src={resolved}
        muted
        autoPlay
        loop
        playsInline
        preload="auto"
      />
    );
  }

  // GIF (and other images): <img> keeps animation; key remounts after replace.
  // eslint-disable-next-line @next/next/no-img-element
  return <img key={resolved} src={resolved} alt="" />;
}
