"use client";

import { useEffect, useRef, useState } from "react";
import { useMediaVersion } from "@/components/MediaVersionProvider";
import { withMediaVersion } from "@/lib/media-version";

type LoopedVideoProps = {
  src: string;
  className?: string;
  ariaLabel?: string;
  poster?: string;
  priority?: boolean;
};

/**
 * Mobile-safe looping cover video:
 * - keeps poster until real frames paint (no grey flash)
 * - attaches <source> only when near viewport so 20× MP4s don't fight for bandwidth
 * - reloads when cache-bust version changes after admin replace
 */
export default function LoopedVideo({
  src,
  className,
  ariaLabel,
  poster,
  priority = false,
}: LoopedVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const version = useMediaVersion();
  const mediaSrc = withMediaVersion(src, version);
  const mediaPoster = poster ? withMediaVersion(poster, version) : undefined;
  const [shouldLoad, setShouldLoad] = useState(priority);
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const unlockAttrs = () => {
      video.muted = true;
      video.defaultMuted = true;
      video.volume = 0;
      video.playsInline = true;
      video.setAttribute("muted", "");
      video.setAttribute("playsinline", "true");
      video.setAttribute("webkit-playsinline", "true");
      video.setAttribute("x5-playsinline", "true");
      video.removeAttribute("controls");
    };

    unlockAttrs();

    const tryPlay = () => {
      if (document.hidden) return;
      unlockAttrs();
      const playPromise = video.play();
      if (playPromise) void playPromise.catch(() => {});
    };

    const tryPause = () => {
      if (!video.paused) video.pause();
    };

    const onPlaying = () => setIsPlaying(true);
    const onWaiting = () => {
      // Keep poster visible underneath while buffering (CSS).
      if (video.readyState < 2) setIsPlaying(false);
    };
    const onPause = () => {
      if (video.readyState < 2) setIsPlaying(false);
    };

    video.addEventListener("playing", onPlaying);
    video.addEventListener("waiting", onWaiting);
    video.addEventListener("pause", onPause);
    video.addEventListener("loadeddata", tryPlay);
    video.addEventListener("canplay", tryPlay);

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && entry.intersectionRatio > 0) {
          setShouldLoad(true);
          tryPlay();
        } else if (!priority) {
          tryPause();
        }
      },
      {
        threshold: [0, 0.01, 0.1],
        rootMargin: priority ? "160px 0px" : "240px 0px",
      },
    );

    observer.observe(video);

    const onVisible = () => {
      if (document.hidden) {
        tryPause();
        return;
      }
      tryPlay();
    };

    const unlockPlayback = () => tryPlay();

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible);
    window.addEventListener("focus", onVisible);
    document.addEventListener("touchstart", unlockPlayback, { passive: true });
    document.addEventListener("touchend", unlockPlayback, { passive: true });

    return () => {
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("waiting", onWaiting);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("loadeddata", tryPlay);
      video.removeEventListener("canplay", tryPlay);
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onVisible);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("touchstart", unlockPlayback);
      document.removeEventListener("touchend", unlockPlayback);
    };
  }, [mediaSrc, priority]);

  // When near viewport (or priority), attach source and force load — needed after replace (?v=).
  useEffect(() => {
    if (!shouldLoad) return;
    const video = videoRef.current;
    if (!video) return;
    setIsPlaying(false);
    video.load();
    video.muted = true;
    const playPromise = video.play();
    if (playPromise) void playPromise.catch(() => {});
  }, [shouldLoad, mediaSrc]);

  return (
    <video
      ref={videoRef}
      className={className}
      data-playing={isPlaying ? "true" : "false"}
      muted
      autoPlay={priority || shouldLoad}
      loop
      playsInline
      disablePictureInPicture
      disableRemotePlayback
      controls={false}
      controlsList="nodownload nofullscreen noremoteplayback"
      preload={shouldLoad ? "auto" : "none"}
      poster={mediaPoster}
      aria-label={ariaLabel}
    >
      {shouldLoad ? (
        <source
          src={mediaSrc}
          type={mediaSrc.includes(".webm") ? "video/webm" : "video/mp4"}
        />
      ) : null}
    </video>
  );
}
