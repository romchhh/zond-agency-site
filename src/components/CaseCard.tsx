import LoopedVideo from "@/components/LoopedVideo";
import MediaImage from "@/components/MediaImage";
import type { CaseItem } from "@/i18n/cases";
import type { Locale } from "@/i18n/config";
import { getCaseDetailPath } from "@/i18n/routing";
import { imageSizes } from "@/lib/media";
import Link from "next/link";

type CaseCardProps = {
  locale: Locale;
  caseItem: CaseItem;
  compact?: boolean;
  titleAs?: "h2" | "h3";
  /** Eager-load first-screen covers so mobile doesn't show grey placeholders. */
  priority?: boolean;
};

function mediaPath(src: string) {
  return src.split(/[?#]/)[0]?.toLowerCase() ?? "";
}

function isAnimated(src: string) {
  const path = mediaPath(src);
  return path.endsWith(".gif") || path.endsWith(".webp");
}

function isVideo(src: string) {
  const path = mediaPath(src);
  return path.endsWith(".mp4") || path.endsWith(".webm");
}

function isImagePoster(src: string) {
  if (!src) return false;
  return !isVideo(src);
}

export default function CaseCard({
  locale,
  caseItem,
  compact = false,
  titleAs = "h3",
  priority = false,
}: CaseCardProps) {
  const href = getCaseDetailPath(locale, caseItem.slug);
  // Empty string from CMS must fall through to cover (?? alone is not enough).
  const coverSrc = caseItem.listCover || caseItem.cover || "";
  const posterSrc =
    (isImagePoster(caseItem.cover) && caseItem.cover) ||
    (isImagePoster(caseItem.listCover || "") ? caseItem.listCover : "") ||
    undefined;
  const TitleTag = titleAs;

  return (
    <Link href={href} className="project-card project-card-link">
      <div className="project-copy">
        <TitleTag>{caseItem.title}</TitleTag>
        {!compact && (caseItem.cardDescription || caseItem.description) ? (
          <p>{caseItem.cardDescription ?? caseItem.description}</p>
        ) : null}
      </div>
      {coverSrc ? (
        <div className="project-img">
          {isVideo(coverSrc) ? (
            <LoopedVideo
              className="project-img-video"
              src={coverSrc}
              ariaLabel={caseItem.title}
              poster={posterSrc}
              priority={priority}
            />
          ) : (
            <MediaImage
              src={coverSrc}
              alt={caseItem.title}
              sizes={imageSizes.project}
              priority={priority}
              unoptimized={isAnimated(coverSrc)}
            />
          )}
        </div>
      ) : null}
    </Link>
  );
}
