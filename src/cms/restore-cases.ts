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

function restoreCatalogItem(current: CaseItem | undefined, fromCode: CaseItem): CaseItem {
  if (!current) return { ...fromCode };
  return {
    ...fromCode,
    // Keep edited copy; media always comes from the repo.
    title: current.title || fromCode.title,
    description: current.description || fromCode.description,
    tagline: current.tagline || fromCode.tagline,
    serviceTag: current.serviceTag || fromCode.serviceTag,
    cardDescription: current.cardDescription || fromCode.cardDescription,
    cover: fromCode.cover,
    listCover: fromCode.listCover,
    media: fromCode.media,
    theme: fromCode.theme ?? current.theme,
    body: fromCode.body ?? current.body,
    blocks: restoreBlocks(fromCode.blocks, current.blocks),
  };
}

/**
 * Hard reset of case media to the files shipped in git (`/assets/cases/...`).
 * Replaces cover/listCover/media/gallery srcs entirely — no leftover /uploads paths.
 * Text edits and captions are kept when possible.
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

    for (const item of fallback) {
      next.push(restoreCatalogItem(bySlug.get(item.slug), item));
      seen.add(item.slug);
    }
    // Custom cases not in the repo catalog stay, but strip upload covers if they match a code case — already handled.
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

    const next: Record<string, unknown> = {
      ...existing,
      shared: {
        ...(typeof existing.shared === "object" && existing.shared ? existing.shared : {}),
        slug: fromCode.shared.slug,
        cover: fromCode.shared.cover,
        listCover: fromCode.shared.listCover,
        media: fromCode.shared.media,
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
      next[locale] = {
        ...currentLocale,
        // Text stays if already edited.
        title: currentLocale.title ?? codeLocale.title,
        description: currentLocale.description ?? codeLocale.description,
        tagline: currentLocale.tagline ?? codeLocale.tagline,
        serviceTag: currentLocale.serviceTag ?? codeLocale.serviceTag,
        cardDescription: currentLocale.cardDescription ?? codeLocale.cardDescription,
        // Media always from code.
        body: codeLocale.body ?? currentLocale.body,
        blocks: restoreBlocks(
          codeLocale.blocks as CaseVisualBlock[] | undefined,
          currentLocale.blocks as CaseVisualBlock[] | undefined,
        ),
      };
    }

    await writeCmsDoc(id, next, { bumpMedia: false, allowDestructive: true });
    bodies.push(id);
  }

  const mediaVersion = bumpMediaVersion();
  return { published, catalogs, bodies, mediaVersion };
}
