import { PUBLISHED_CASE_SLUGS_FOR_CMS } from "@/cms/case-slugs";
import { buildCaseBodyDoc, getCaseCatalogFallback } from "@/cms/seed";
import { bumpMediaVersion, readCmsDoc, writeCmsDoc } from "@/cms/store";
import { mediaMatchKey } from "@/lib/admin/media-captions";
import { locales, type Locale } from "@/i18n/config";
import type { CaseItem, CaseVisualBlock, CaseVisualImage } from "@/i18n/cases/types";

export type CaseRestoreResult = {
  published: string[];
  catalogs: string[];
  bodies: string[];
  mediaVersion: string;
};

function captionMapFromBlocks(blocks: CaseVisualBlock[] | undefined): Map<string, string> {
  const map = new Map<string, string>();
  if (!Array.isArray(blocks)) return map;
  for (const block of blocks) {
    if (block.type !== "gallery") continue;
    for (const image of block.images) {
      if (!image?.src || typeof image.caption !== "string" || !image.caption.trim()) continue;
      map.set(mediaMatchKey(image.src), image.caption);
      const base = image.src.split("/").pop()?.split("?")[0];
      if (base) map.set(base.toLowerCase(), image.caption);
    }
  }
  return map;
}

/** Code owns structure/src; keep CMS captions when the same file basename still exists. */
function restoreBlocks(
  fromCode: CaseVisualBlock[] | undefined,
  current: CaseVisualBlock[] | undefined,
): CaseVisualBlock[] | undefined {
  if (!Array.isArray(fromCode)) return fromCode;
  const captions = captionMapFromBlocks(current);
  return fromCode.map((block) => {
    if (block.type !== "gallery") return block;
    return {
      ...block,
      images: block.images.map((image): CaseVisualImage => {
        const key = mediaMatchKey(image.src);
        const base = image.src.split("/").pop()?.split("?")[0]?.toLowerCase() ?? "";
        const caption = captions.get(key) ?? captions.get(base) ?? image.caption;
        return caption ? { ...image, caption } : { src: image.src };
      }),
    };
  });
}

/** Copy gallery srcs from a healthy locale onto another locale's block structure. */
function copyGallerySrcs(
  fromBlocks: CaseVisualBlock[] | undefined,
  toBlocks: CaseVisualBlock[] | undefined,
): CaseVisualBlock[] | undefined {
  if (!Array.isArray(fromBlocks) || !Array.isArray(toBlocks)) return toBlocks;
  const srcs: string[] = [];
  for (const block of fromBlocks) {
    if (block.type !== "gallery") continue;
    for (const image of block.images) {
      if (image?.src) srcs.push(image.src);
    }
  }
  if (!srcs.length) return toBlocks;
  let cursor = 0;
  return toBlocks.map((block) => {
    if (block.type !== "gallery") return block;
    return {
      ...block,
      images: block.images.map((image) => {
        const nextSrc = srcs[cursor];
        cursor += 1;
        if (!nextSrc) return image;
        return { ...image, src: nextSrc };
      }),
    };
  });
}

function isCmsUpload(src: string | undefined): boolean {
  return typeof src === "string" && src.includes("/uploads/cms/");
}

/** Prefer admin uploads over repo assets so deploy restore never wipes CMS media. */
function preferMedia(current: string | undefined, fromCode: string | undefined): string | undefined {
  if (isCmsUpload(current)) return current;
  return fromCode ?? current;
}

/**
 * Keep CMS media lists that still have admin uploads — even when corrupted
 * (duplicates). Never fall back to repo `/assets` while uploads remain;
 * healing belongs to heal-case-gallery-dupes / backup restore.
 */
function preferMediaList(current: string[] | undefined, fromCode: string[] | undefined): string[] | undefined {
  if (Array.isArray(current) && current.some(isCmsUpload)) return current;
  if (mediaListLooksCorrupted(current)) return fromCode ?? current;
  return fromCode ?? current;
}

function blocksHaveUploads(blocks: CaseVisualBlock[] | undefined): boolean {
  return Array.isArray(blocks) && JSON.stringify(blocks).includes("/uploads/cms/");
}

/** True when gallery collapsed to ~one repeated src (admin rewrite bug). */
function galleryLooksCorrupted(blocks: CaseVisualBlock[] | undefined): boolean {
  if (!Array.isArray(blocks)) return false;
  const srcs: string[] = [];
  for (const block of blocks) {
    if (block.type !== "gallery") continue;
    for (const image of block.images) {
      if (image?.src) srcs.push(mediaMatchKey(image.src));
    }
  }
  if (srcs.length < 3) return false;
  const unique = new Set(srcs).size;
  return unique / srcs.length <= 0.35;
}

function mediaListLooksCorrupted(media: string[] | undefined): boolean {
  if (!Array.isArray(media) || media.length < 3) return false;
  const unique = new Set(media.map((item) => mediaMatchKey(item))).size;
  return unique / media.length <= 0.35;
}

function countGalleryImages(blocks: CaseVisualBlock[] | undefined): number {
  if (!Array.isArray(blocks)) return 0;
  let total = 0;
  for (const block of blocks) {
    if (block.type !== "gallery") continue;
    total += block.images?.length ?? 0;
  }
  return total;
}

function galleryIsHealthy(blocks: CaseVisualBlock[] | undefined): boolean {
  if (!Array.isArray(blocks)) return false;
  const srcs: string[] = [];
  for (const block of blocks) {
    if (block.type !== "gallery") continue;
    for (const image of block.images) {
      if (image?.src) srcs.push(mediaMatchKey(image.src));
    }
  }
  if (srcs.length < 3) return false;
  return new Set(srcs).size / srcs.length >= 0.75;
}

/**
 * Pick gallery blocks for a locale without wiping admin uploads.
 * - Healthy (or any upload-bearing) CMS blocks win over code assets.
 * - Corrupted upload galleries stay as-is (heal/backup tools fix them).
 * - Corrupted non-upload galleries may copy from a healthy sibling locale.
 * - Only fall back to repo assets when CMS has no uploads at all.
 */
function resolveBlocks(options: {
  current: CaseVisualBlock[] | undefined;
  fromCode: CaseVisualBlock[] | undefined;
  siblingHealthy?: CaseVisualBlock[] | undefined;
}): CaseVisualBlock[] | undefined {
  const { current, fromCode, siblingHealthy } = options;
  const hasUploads = blocksHaveUploads(current);
  const corrupted = galleryLooksCorrupted(current);
  const emptyGallery =
    countGalleryImages(current) === 0 && countGalleryImages(fromCode) >= 3;

  if (hasUploads && !emptyGallery) {
    // Never replace admin uploads with /assets from code.
    return current;
  }
  if (emptyGallery) {
    if (siblingHealthy && galleryIsHealthy(siblingHealthy)) {
      return copyGallerySrcs(siblingHealthy, fromCode) ?? siblingHealthy;
    }
    return restoreBlocks(fromCode, current);
  }
  if (!corrupted && Array.isArray(current) && current.length) {
    return current;
  }
  if (siblingHealthy && galleryIsHealthy(siblingHealthy)) {
    return copyGallerySrcs(siblingHealthy, current ?? fromCode) ?? siblingHealthy;
  }
  return restoreBlocks(fromCode, current);
}

function restoreCatalogItem(
  current: CaseItem | undefined,
  fromCode: CaseItem,
  siblingHealthyBlocks?: CaseVisualBlock[],
): CaseItem {
  if (!current) return { ...fromCode };
  const keepUploadBody = blocksHaveUploads(current.blocks) || !galleryLooksCorrupted(current.blocks);
  return {
    ...fromCode,
    // Keep edited copy; keep /uploads/cms media from CMS when present.
    title: current.title || fromCode.title,
    description: current.description || fromCode.description,
    tagline: current.tagline || fromCode.tagline,
    serviceTag: current.serviceTag || fromCode.serviceTag,
    cardDescription: current.cardDescription || fromCode.cardDescription,
    cover: preferMedia(current.cover, fromCode.cover) ?? fromCode.cover,
    listCover: preferMedia(current.listCover, fromCode.listCover),
    media: preferMediaList(current.media, fromCode.media) ?? fromCode.media,
    theme: fromCode.theme ?? current.theme,
    body: keepUploadBody || blocksHaveUploads(current.blocks)
      ? (current.body ?? fromCode.body)
      : (fromCode.body ?? current.body),
    blocks: resolveBlocks({
      current: current.blocks,
      fromCode: fromCode.blocks,
      siblingHealthy: siblingHealthyBlocks,
    }),
  };
}

/**
 * Align published cases with repo structure/text fallbacks.
 * Admin uploads under `/uploads/cms` are kept; only missing/non-upload media
 * falls back to `/assets/cases/...` from code.
 */
export async function restoreCasesFromCode(): Promise<CaseRestoreResult> {
  const codeSlugs = [...PUBLISHED_CASE_SLUGS_FOR_CMS];
  const currentPublished = (await readCmsDoc<string[]>("cases/published")) ?? [];
  const extras = currentPublished.filter(
    (slug) => !codeSlugs.includes(slug as (typeof codeSlugs)[number]),
  );
  const published = [...codeSlugs, ...extras];
  await writeCmsDoc("cases/published", published, {
    bumpMedia: false,
    allowDestructive: true,
  });

  const catalogs: string[] = [];
  for (const locale of locales) {
    const id = `cases/catalog/${locale}`;
    const fallback = getCaseCatalogFallback(locale);
    const fromCms = (await readCmsDoc<CaseItem[]>(id)) ?? [];
    const bySlug = new Map(fromCms.filter((item) => item?.slug).map((item) => [item.slug, item]));
    const seen = new Set<string>();
    const next: CaseItem[] = [];

    // Precompute healthy galleries per slug across all catalog locales for sibling heal.
    const healthyBySlug = new Map<string, CaseVisualBlock[]>();
    for (const peer of locales) {
      const peerItems = peer === locale ? fromCms : ((await readCmsDoc<CaseItem[]>(`cases/catalog/${peer}`)) ?? []);
      for (const item of peerItems) {
        if (!item?.slug || healthyBySlug.has(item.slug)) continue;
        if (galleryIsHealthy(item.blocks)) healthyBySlug.set(item.slug, item.blocks!);
      }
    }

    for (const item of fallback) {
      next.push(restoreCatalogItem(bySlug.get(item.slug), item, healthyBySlug.get(item.slug)));
      seen.add(item.slug);
    }
    // Custom cases not in the repo catalog stay.
    for (const item of fromCms) {
      if (!item?.slug || seen.has(item.slug)) continue;
      next.push(item);
    }

    await writeCmsDoc(id, next, { bumpMedia: false, allowDestructive: true });
    catalogs.push(id);
  }

  const bodies: string[] = [];
  for (const slug of codeSlugs) {
    const id = `cases/body/${slug}`;
    const fromCode = buildCaseBodyDoc(slug);
    if (!fromCode) continue;
    const existing = await readCmsDoc<Record<string, unknown>>(id);

    if (!existing) {
      await writeCmsDoc(id, fromCode, { bumpMedia: false, allowDestructive: true });
      bodies.push(id);
      continue;
    }

    const existingShared =
      typeof existing.shared === "object" && existing.shared
        ? (existing.shared as Record<string, unknown>)
        : {};

    // Find a healthy locale gallery (prefer ones with uploads) before touching anything.
    let siblingHealthy: CaseVisualBlock[] | undefined;
    for (const locale of locales) {
      const loc = existing[locale];
      if (!loc || typeof loc !== "object") continue;
      const blocks = (loc as Record<string, unknown>).blocks as CaseVisualBlock[] | undefined;
      if (!galleryIsHealthy(blocks)) continue;
      if (!siblingHealthy || blocksHaveUploads(blocks)) {
        siblingHealthy = blocks;
        if (blocksHaveUploads(blocks)) break;
      }
    }

    const next: Record<string, unknown> = {
      ...existing,
      shared: {
        ...existingShared,
        slug: fromCode.shared.slug,
        cover:
          preferMedia(
            typeof existingShared.cover === "string" ? existingShared.cover : undefined,
            fromCode.shared.cover,
          ) ?? fromCode.shared.cover,
        listCover: preferMedia(
          typeof existingShared.listCover === "string" ? existingShared.listCover : undefined,
          fromCode.shared.listCover,
        ),
        media:
          preferMediaList(
            Array.isArray(existingShared.media) ? (existingShared.media as string[]) : undefined,
            fromCode.shared.media,
          ) ?? fromCode.shared.media,
        theme: fromCode.shared.theme,
      },
    };

    for (const locale of locales) {
      const codeLocale = fromCode[locale as Locale] as Record<string, unknown> | undefined;
      if (!codeLocale) continue;
      const currentLocale =
        existing[locale] && typeof existing[locale] === "object"
          ? (existing[locale] as Record<string, unknown>)
          : {};
      const currentBlocks = currentLocale.blocks as CaseVisualBlock[] | undefined;
      const codeBlocks = codeLocale.blocks as CaseVisualBlock[] | undefined;
      const resolved = resolveBlocks({
        current: currentBlocks,
        fromCode: codeBlocks,
        siblingHealthy,
      });
      const keepCmsBody =
        blocksHaveUploads(currentBlocks) ||
        (!galleryLooksCorrupted(currentBlocks) && Array.isArray(currentBlocks));
      next[locale] = {
        ...currentLocale,
        // Text stays if already edited.
        title: currentLocale.title ?? codeLocale.title,
        description: currentLocale.description ?? codeLocale.description,
        tagline: currentLocale.tagline ?? codeLocale.tagline,
        serviceTag: currentLocale.serviceTag ?? codeLocale.serviceTag,
        cardDescription: currentLocale.cardDescription ?? codeLocale.cardDescription,
        body: keepCmsBody
          ? (currentLocale.body ?? codeLocale.body)
          : (codeLocale.body ?? currentLocale.body),
        blocks: resolved,
      };
    }

    await writeCmsDoc(id, next, { bumpMedia: false, allowDestructive: true });
    bodies.push(id);
  }

  const mediaVersion = bumpMediaVersion();
  return { published, catalogs, bodies, mediaVersion };
}
