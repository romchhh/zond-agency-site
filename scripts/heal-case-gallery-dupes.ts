/**
 * Repair case body galleries where one src was broadcast to every slot.
 *
 * Strategy per locale:
 * 1) If shared.media is diverse, rewrite gallery images in flattened order from it.
 * 2) Else copy gallery srcs from a healthy locale (prefer uk → en → ru).
 * 3) Else leave as-is and report.
 *
 * Usage:
 *   npx tsx scripts/heal-case-gallery-dupes.ts
 *   npx tsx scripts/heal-case-gallery-dupes.ts home-hub
 *   npx tsx scripts/heal-case-gallery-dupes.ts --write
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildCaseBodyDoc } from "../src/cms/seed";
import { bumpMediaVersion, cmsRootDir } from "../src/cms/store";
import { mediaMatchKey } from "../src/lib/admin/media-captions";

const LOCALES = ["uk", "en", "ru"] as const;
type Locale = (typeof LOCALES)[number];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function flattenGallerySrcs(blocks: unknown): string[] {
  if (!Array.isArray(blocks)) return [];
  const out: string[] = [];
  for (const block of blocks) {
    if (!isPlainObject(block) || block.type !== "gallery" || !Array.isArray(block.images)) continue;
    for (const image of block.images) {
      if (isPlainObject(image) && typeof image.src === "string") out.push(image.src);
    }
  }
  return out;
}

function uniqueRatio(srcs: string[]): { unique: number; total: number; ratio: number; top: string } {
  const map = new Map<string, number>();
  let top = "";
  let topCount = 0;
  for (const src of srcs) {
    const key = mediaMatchKey(src);
    const next = (map.get(key) ?? 0) + 1;
    map.set(key, next);
    if (next > topCount) {
      topCount = next;
      top = key;
    }
  }
  const total = srcs.length;
  const unique = map.size;
  return { unique, total, ratio: total ? unique / total : 1, top };
}

function toPublicSrc(src: string): string {
  const cleaned = src.trim();
  if (!cleaned) return cleaned;
  if (cleaned.startsWith("/assets/") || cleaned.startsWith("/uploads/")) return cleaned;
  if (cleaned.startsWith("media/")) return `/assets/cases/${cleaned.slice("media/".length)}`;
  return cleaned;
}

function applyMediaListToBlocks(blocks: unknown, media: string[]): unknown {
  if (!Array.isArray(blocks) || !media.length) return blocks;
  const publicMedia = media.map(toPublicSrc);
  let cursor = 0;
  let gallerySlots = 0;
  const mapped = blocks.map((block) => {
    if (!isPlainObject(block) || block.type !== "gallery" || !Array.isArray(block.images)) {
      return block;
    }
    gallerySlots += block.images.length;
    const images = block.images.map((image) => {
      const slot = cursor;
      cursor += 1;
      if (!isPlainObject(image)) return image;
      const nextSrc = publicMedia[slot];
      if (!nextSrc) return image;
      return { ...image, src: nextSrc };
    });
    return { ...block, images };
  });

  // Banner-strip may have dropped every gallery block — rebuild from media.
  if (gallerySlots === 0 && publicMedia.length) {
    const images = publicMedia.map((src) => ({ src }));
    const gallery = { type: "gallery", layout: "wide", images };
    return [...mapped, gallery];
  }
  return mapped;
}

function copyGallerySrcs(fromBlocks: unknown, toBlocks: unknown): unknown {
  const srcs = flattenGallerySrcs(fromBlocks);
  return applyMediaListToBlocks(toBlocks, srcs);
}

async function healDoc(filePath: string, write: boolean): Promise<boolean> {
  const raw = await readFile(filePath, "utf8");
  const doc = JSON.parse(raw) as Record<string, unknown>;
  const shared = isPlainObject(doc.shared) ? doc.shared : {};
  const media = Array.isArray(shared.media)
    ? shared.media.filter((item): item is string => typeof item === "string")
    : [];
  const mediaStats = uniqueRatio(media);

  const localeStats = Object.fromEntries(
    LOCALES.map((locale) => {
      const data = doc[locale];
      const blocks = isPlainObject(data) ? data.blocks : undefined;
      return [locale, uniqueRatio(flattenGallerySrcs(blocks))];
    }),
  ) as Record<Locale, ReturnType<typeof uniqueRatio>>;

  function outOfSync(locale: Locale): boolean {
    const data = doc[locale];
    const blocks = isPlainObject(data) ? data.blocks : undefined;
    const srcs = flattenGallerySrcs(blocks);
    if (!media.length || !srcs.length) return false;
    const n = Math.min(media.length, srcs.length);
    for (let i = 0; i < n; i += 1) {
      if (mediaMatchKey(media[i]!) !== mediaMatchKey(srcs[i]!)) return true;
    }
    return false;
  }

  const hasHealthyLocale = LOCALES.some((locale) => {
    const stats = localeStats[locale];
    return stats.total >= 3 && stats.ratio >= 0.75;
  });

  const corrupted = LOCALES.filter((locale) => {
    const stats = localeStats[locale];
    // Banner-strip after cover broadcast left the gallery blank.
    if (stats.total === 0 && (mediaStats.total >= 3 || hasHealthyLocale || mediaStats.total === 0)) {
      return true;
    }
    if (stats.total >= 3 && stats.ratio <= 0.35) return true;
    // Media list healthy but blocks still point at old/wrong files.
    return mediaStats.ratio >= 0.75 && outOfSync(locale);
  });
  if (!corrupted.length) return false;

  // Prefer a healthy locale that still has admin uploads over asset-only ones.
  const healthyLocale =
    LOCALES.find((locale) => {
      const stats = localeStats[locale];
      if (!(stats.total >= 3 && stats.ratio >= 0.75)) return false;
      const data = doc[locale];
      const blocks = isPlainObject(data) ? data.blocks : undefined;
      return flattenGallerySrcs(blocks).some((src) => src.includes("/uploads/cms/"));
    }) ??
    LOCALES.find((locale) => {
      const stats = localeStats[locale];
      return stats.total >= 3 && stats.ratio >= 0.75;
    });

  console.log(
    path.basename(filePath, ".json"),
    "corrupted=",
    corrupted.join(","),
    "mediaUnique=",
    `${mediaStats.unique}/${mediaStats.total}`,
    "healthyLocale=",
    healthyLocale ?? "none",
  );

  if (!write) return true;

  const slug = path.basename(filePath, ".json");
  const fromCode = buildCaseBodyDoc(slug);
  const codeShared = fromCode && isPlainObject(fromCode.shared) ? fromCode.shared : null;
  const codeMedia = codeShared && Array.isArray(codeShared.media)
    ? codeShared.media.filter((item): item is string => typeof item === "string")
    : [];
  const mediaHasUploads = media.some((src) => src.includes("/uploads/cms/"));

  // If shared.media collapsed, prefer a healthy locale's gallery srcs over repo assets.
  // Never wipe remaining /uploads/cms paths with /assets from code.
  if (mediaStats.total >= 3 && mediaStats.ratio <= 0.35) {
    if (healthyLocale && isPlainObject(doc[healthyLocale])) {
      const fromLocale = flattenGallerySrcs(
        (doc[healthyLocale] as Record<string, unknown>).blocks,
      );
      if (fromLocale.length >= 3 && uniqueRatio(fromLocale).ratio >= 0.75) {
        doc.shared = { ...shared, media: fromLocale };
        console.log(`  restored shared.media from ${healthyLocale} (${fromLocale.length})`);
      } else if (!mediaHasUploads && codeMedia.length) {
        doc.shared = { ...shared, media: codeMedia };
        console.log(`  restored shared.media from code (${codeMedia.length})`);
      } else {
        console.log(`  keep shared.media (uploads present or no healthy source)`);
      }
    } else if (!mediaHasUploads && codeMedia.length) {
      doc.shared = { ...shared, media: codeMedia };
      console.log(`  restored shared.media from code (${codeMedia.length})`);
    } else {
      console.log(`  keep shared.media (uploads present or no healthy source)`);
    }
  }

  const effectiveMedia = Array.isArray((doc.shared as Record<string, unknown> | undefined)?.media)
    ? ((doc.shared as Record<string, unknown>).media as string[]).filter(
        (item): item is string => typeof item === "string",
      )
    : media;
  const effectiveMediaStats = uniqueRatio(effectiveMedia);
  const localeHasUploads = (locale: Locale) =>
    flattenGallerySrcs(
      isPlainObject(doc[locale]) ? (doc[locale] as Record<string, unknown>).blocks : undefined,
    ).some((src) => src.includes("/uploads/cms/"));

  let changed = false;
  for (const locale of corrupted) {
    const data = doc[locale];
    if (!isPlainObject(data)) continue;
    let nextBlocks = data.blocks;
    let source = "";
    if (effectiveMediaStats.total >= 3 && effectiveMediaStats.ratio >= 0.75) {
      nextBlocks = applyMediaListToBlocks(data.blocks, effectiveMedia);
      source = "shared.media";
    } else if (healthyLocale && isPlainObject(doc[healthyLocale])) {
      nextBlocks = copyGallerySrcs(doc[healthyLocale].blocks, data.blocks);
      source = healthyLocale;
    } else if (!localeHasUploads(locale) && fromCode && isPlainObject(fromCode[locale])) {
      // Last resort only when this locale has no admin uploads left.
      nextBlocks = copyGallerySrcs(
        (fromCode[locale] as Record<string, unknown>).blocks,
        data.blocks,
      );
      source = "code";
    } else {
      console.log(`  skip ${locale}: no healthy source (refusing to wipe uploads)`);
      continue;
    }
    doc[locale] = { ...data, blocks: nextBlocks };
    changed = true;
    console.log(`  healed ${locale} from ${source}`);
  }

  if (changed) {
    const text = `${JSON.stringify(doc, null, 2)}\n`;
    await writeFile(filePath, text, "utf8");
  }
  return changed;
}

async function main() {
  const args = process.argv.slice(2);
  const write = args.includes("--write");
  const only = args.filter((arg) => arg !== "--write");
  const bodyDir = path.join(cmsRootDir(), "cases", "body");
  const files = (await readdir(bodyDir))
    .filter((name) => name.endsWith(".json"))
    .filter((name) => !only.length || only.includes(name.replace(/\.json$/, "")))
    .sort();

  let found = 0;
  let written = 0;
  for (const name of files) {
    const changed = await healDoc(path.join(bodyDir, name), write);
    if (changed) {
      found += 1;
      if (write) written += 1;
    }
  }

  if (write && written) {
    const version = bumpMediaVersion();
    console.log(`media-version=${version}`);
  }
  console.log(
    write
      ? `Done. Healed ${written}/${files.length} docs.`
      : `Scan done. ${found} corrupted doc(s). Re-run with --write to apply.`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
