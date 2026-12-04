"use client";

import { useArticleGallery } from "@/components/ArticleGallery";
import LoopedVideo from "@/components/LoopedVideo";
import { useMediaVersion } from "@/components/MediaVersionProvider";
import { withMediaVersion } from "@/lib/media-version";
import type { CaseHeroMedia } from "@/lib/case-content";
import {
  caseImageDefaultSrc,
  caseImageSizes,
  caseImageSrcSet,
  isCasePassthroughMedia,
  lightboxCaseImageUrl,
} from "@/lib/case-image";
import { preloadImage } from "@/lib/image-preload";

type CaseVisualHeroProps = {
  hero: CaseHeroMedia;
  title: string;
  caption: string;
  /** Still image shown while hero video buffers (mobile). */
  poster?: string;
};

export default function CaseVisualHero({
  hero,
  title,
  caption,
  poster,
}: CaseVisualHeroProps) {
  const gallery = useArticleGallery();
  const version = useMediaVersion();
  const shownSrc = withMediaVersion(
    hero.kind === "vid" || isCasePassthroughMedia(hero.src)
      ? hero.src
      : caseImageDefaultSrc(hero.src),
    version,
  );
  const posterSrc = poster
    ? withMediaVersion(
        isCasePassthroughMedia(poster) ? poster : caseImageDefaultSrc(poster),
        version,
      )
    : undefined;

  return (
    <figure className="media wide">
      <button
        type="button"
        className="image-button"
        aria-label={`Збільшити: ${caption}`}
        onClick={() => gallery.openAt(0)}
        onMouseEnter={() => {
          if (hero.kind !== "vid" && !isCasePassthroughMedia(hero.src)) {
            void preloadImage(lightboxCaseImageUrl(hero.src));
          }
        }}
      >
        {hero.kind === "vid" ? (
          <LoopedVideo
            className="case-visual-hero-video"
            src={shownSrc}
            ariaLabel={title}
            poster={posterSrc}
            priority
          />
        ) : (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            key={shownSrc}
            src={shownSrc}
            srcSet={
              isCasePassthroughMedia(hero.src)
                ? undefined
                : caseImageSrcSet(hero.src)
            }
            sizes={caseImageSizes(true)}
            alt={caption}
            loading="eager"
            decoding="async"
            fetchPriority="high"
            draggable={false}
          />
        )}
      </button>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}
