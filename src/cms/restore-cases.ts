import { PUBLISHED_CASE_SLUGS_FOR_CMS } from "@/cms/case-slugs";
import { buildCaseBodyDoc, getCaseCatalogFallback } from "@/cms/seed";
import { readCmsDoc, writeCmsDoc } from "@/cms/store";
import { locales, type Locale } from "@/i18n/config";
import type { CaseItem, CaseVisualBlock } from "@/i18n/cases/types";

const MEDIA_TAG_RE = /\[(?:IMG|VID):\s*.+?\]/g;

export type CaseRestoreResult = {
  published: string[];
  catalogs: string[];
  bodies: string[];
};

function codeGallerySrcs(blocks: CaseVisualBlock[] | undefined): string[] {
  if (!Array.isArray(blocks)) return [];
  const srcs: string[] = [];
  for (const block of blocks) {
    if (block.type !== "gallery") continue;
    for (const image of block.images) {
      if (image?.src) srcs.push(image.src);
    }
  }
  return srcs;
}

function restoreBlocks(
  current: CaseVisualBlock[] | undefined,
  fromCode: CaseVisualBlock[] | undefined,
): CaseVisualBlock[] | undefined {
  if (!Array.isArray(fromCode)) return current;
  if (!Array.isArray(current)) return fromCode;
  const srcs = codeGallerySrcs(fromCode);
  let index = 0;
  return current.map((block) => {
    if (block.type !== "gallery") return block;
    return {
      ...block,
      images: block.images.map((image) => {
        const src = srcs[index] ?? image.src;
        index += 1;
        return { ...image, src };
      }),
    };
  });
}

function restoreBodyTags(current: string | undefined, fromCode: string | undefined): string | undefined {
  if (typeof fromCode !== "string") return current;
  if (typeof current !== "string") return fromCode;
  const tags = [...fromCode.matchAll(MEDIA_TAG_RE)].map((match) => match[0]);
  if (!tags.length) return current;
  let index = 0;
  return current.replace(MEDIA_TAG_RE, (tag) => {
    const next = tags[index];
    index += 1;
    return next ?? tag;
  });
}

function restoreCatalogItem(current: CaseItem, fromCode: CaseItem): CaseItem {
  return {
    ...current,
    cover: fromCode.cover,
    listCover: fromCode.listCover,
    media: fromCode.media,
    blocks: restoreBlocks(current.blocks, fromCode.blocks),
    body: restoreBodyTags(current.body, fromCode.body) ?? current.body,
  };
}

/**
 * Roll case listings and media back to the files shipped in the repo.
 * Text (titles, captions, descriptions) stays. data/uploads is not deleted.
 */
export async function restoreCasesFromCode(): Promise<CaseRestoreResult> {
  const codeSlugs = [...PUBLISHED_CASE_SLUGS_FOR_CMS];
  const currentPublished = (await readCmsDoc<string[]>("cases/published")) ?? [];
  const extras = currentPublished.filter((slug) => !codeSlugs.includes(slug as (typeof codeSlugs)[number]));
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
      const current = bySlug.get(item.slug);
      next.push(current ? restoreCatalogItem(current, item) : item);
      seen.add(item.slug);
    }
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
    const shared = {
      ...(typeof existing.shared === "object" && existing.shared ? existing.shared : {}),
      ...fromCode.shared,
    };
    const next: Record<string, unknown> = { ...existing, shared };
    for (const locale of locales) {
      const codeLocale = fromCode[locale as Locale];
      const currentLocale = existing[locale];
      if (!codeLocale) continue;
      if (!currentLocale || typeof currentLocale !== "object") {
        next[locale] = codeLocale;
        continue;
      }
      const currentRecord = currentLocale as Record<string, unknown>;
      const codeRecord = codeLocale as Record<string, unknown>;
      next[locale] = {
        ...currentRecord,
        media: codeRecord.media,
        blocks: restoreBlocks(
          currentRecord.blocks as CaseVisualBlock[] | undefined,
          codeRecord.blocks as CaseVisualBlock[] | undefined,
        ),
        body: restoreBodyTags(
          typeof currentRecord.body === "string" ? currentRecord.body : undefined,
          typeof codeRecord.body === "string" ? codeRecord.body : undefined,
        ),
      };
    }
    await writeCmsDoc(id, next, { bumpMedia: false, allowDestructive: true });
    bodies.push(id);
  }

  return { published, catalogs, bodies };
}
