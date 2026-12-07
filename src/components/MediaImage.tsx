"use client";

import Image from "next/image";
import { useMediaVersion } from "@/components/MediaVersionProvider";
import { withMediaVersion } from "@/lib/media-version";

type MediaImageProps = {
  src: string;
  alt: string;
  sizes: string;
  priority?: boolean;
  className?: string;
  unoptimized?: boolean;
};

export default function MediaImage({
  src,
  alt,
  sizes,
  priority = false,
  className,
  unoptimized = false,
}: MediaImageProps) {
  const version = useMediaVersion();
  const resolvedSrc = withMediaVersion(src, version);

  // Skip optimizer for frequently replaced media so file swaps show after refresh
  // (and avoid stale /_next/image cache / Vercel 402 on case assets).
  const skipOptimizer =
    unoptimized ||
    src.includes("/assets/cases/") ||
    src.includes("/assets/photography/") ||
    src.includes("/services/") ||
    src.includes("/uploads/");

  // Direct file + ?v= . next/image rejects that query and the slot stays a grey box.
  // Do not force object-fit here — service icons need contain, covers need cover (CSS).
  if (skipOptimizer) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        key={resolvedSrc}
        src={resolvedSrc}
        alt={alt}
        className={className}
        decoding="async"
        draggable={false}
        {...(priority
          ? { fetchPriority: "high" as const }
          : { loading: "lazy" as const })}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
        }}
      />
    );
  }

  return (
    <Image
      key={resolvedSrc}
      src={resolvedSrc}
      alt={alt}
      fill
      sizes={sizes}
      quality={90}
      priority={priority}
      {...(priority ? { fetchPriority: "high" as const } : { loading: "lazy" as const })}
      decoding="async"
      className={className}
    />
  );
}
