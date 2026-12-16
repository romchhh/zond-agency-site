import { locales, type Locale } from "@/i18n/config";
import { stripMediaVersion } from "@/lib/media-version";

export type LocalizedCaption = Partial<Record<Locale, string>>;
export type MediaCaptionsStore = Record<string, string | LocalizedCaption>;

export function mediaMatchKey(path: string): string {
  return path
    .trim()
    .replace(/[?#].*$/, "")
    .replace(/^https?:\/\/[^/]+/i, "")
    .replace(/^\/assets\/cases\//i, "")
    .replace(/^assets\/cases\//i, "")
    .replace(/^\/media\//i, "")
    .replace(/^media\//i, "")
    .replace(/^\//, "")
    .toLowerCase();
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function captionsFromBlocks(blocks: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!Array.isArray(blocks)) return out;
  for (const block of blocks) {
    if (!isPlainObject(block) || block.type !== "gallery" || !Array.isArray(block.images)) continue;
    for (const image of block.images) {
      if (!isPlainObject(image) || typeof image.src !== "string") continue;
      if (typeof image.caption === "string" && image.caption.trim()) {
        out[mediaMatchKey(image.src)] = image.caption;
      }
    }
  }
  return out;
}

export function applyCaptionToBlocks(blocks: unknown, mediaPath: string, caption: string): unknown {
  if (!Array.isArray(blocks)) return blocks;
  const key = mediaMatchKey(mediaPath);
  return blocks.map((block) => {
    if (!isPlainObject(block) || block.type !== "gallery" || !Array.isArray(block.images)) return block;
    let changed = false;
    const images = block.images.map((image) => {
      if (!isPlainObject(image) || typeof image.src !== "string") return image;
      if (mediaMatchKey(image.src) !== key) return image;
      changed = true;
      if (!caption.trim()) {
        const { caption: _removed, ...rest } = image;
        void _removed;
        return rest;
      }
      return { ...image, caption };
    });
    return changed ? { ...block, images } : block;
  });
}

export function normalizeCaptionEntry(
  value: string | LocalizedCaption | undefined,
  fallbackLocale: Locale,
): LocalizedCaption {
  if (!value) return {};
  if (typeof value === "string") {
    return value.trim() ? { [fallbackLocale]: value } : {};
  }
  const next: LocalizedCaption = {};
  for (const locale of locales) {
    const text = value[locale];
    if (typeof text === "string" && text.trim()) next[locale] = text;
  }
  return next;
}

export function normalizeMediaCaptions(
  store: MediaCaptionsStore | undefined,
  fallbackLocale: Locale,
): Record<string, LocalizedCaption> {
  const out: Record<string, LocalizedCaption> = {};
  if (!store) return out;
  for (const [key, value] of Object.entries(store)) {
    const entry = normalizeCaptionEntry(value, fallbackLocale);
    if (Object.keys(entry).length) out[key] = entry;
  }
  return out;
}

export function applyLocalizedCaptionsToBlocks(
  blocks: unknown,
  captions: Record<string, LocalizedCaption>,
  locale: Locale,
): unknown {
  let next = blocks;
  for (const [path, entry] of Object.entries(captions)) {
    next = applyCaptionToBlocks(next, path, entry[locale] ?? "");
  }
  return next;
}

const MEDIA_TAG_RE = /\[(IMG|VID):\s*([^\]]+)\]/gi;

/**
 * Point every stored copy of `from` (gallery srcs, body [IMG]/[VID] tags, cover fields)
 * at `to`. Uses exact mediaMatchKey equality only — never substring replace, which used
 * to turn one gallery swap into "the same photo everywhere".
 */
export function replaceMediaSrc(value: unknown, from: string, to: string): unknown {
  const toPath = stripMediaVersion(to).trim();
  const fromKey = mediaMatchKey(from);
  const toKey = mediaMatchKey(toPath);
  if (!fromKey || !toPath || fromKey === toKey) return value;

  function rewritePlainPath(input: string): string {
    const stripped = stripMediaVersion(input.trim());
    if (!stripped) return input;
    return mediaMatchKey(stripped) === fromKey ? toPath : input;
  }

  function rewriteBody(input: string): string {
    return input.replace(MEDIA_TAG_RE, (full, kind: string, rawPath: string) => {
      const path = String(rawPath ?? "").trim();
      if (!path || mediaMatchKey(path) !== fromKey) return full;
      return `[${kind}: ${toPath}]`;
    });
  }

  function walk(node: unknown): unknown {
    if (typeof node === "string") {
      if (node.includes("[IMG:") || node.includes("[VID:")) return rewriteBody(node);
      // Structured path fields only — never rewrite arbitrary prose via substring.
      if (node.includes("/") || node.startsWith("media/")) return rewritePlainPath(node);
      return node;
    }
    if (Array.isArray(node)) return node.map(walk);
    if (!isPlainObject(node)) return node;

    // Gallery image objects: replace only `.src` by exact key.
    if (typeof node.src === "string" && ("caption" in node || mediaMatchKey(node.src))) {
      const nextSrc = rewritePlainPath(node.src);
      if (nextSrc === node.src) {
        const out: Record<string, unknown> = {};
        for (const [key, child] of Object.entries(node)) out[key] = walk(child);
        return out;
      }
      return { ...node, src: nextSrc };
    }

    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(node)) out[key] = walk(child);
    return out;
  }

  return walk(value);
}

type MediaCarrier = {
  media?: string[];
  cover?: string;
  listCover?: string;
  blocks?: unknown;
  body?: unknown;
};

function asPath(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function asPathList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

/**
 * Replace the N-th gallery image across blocks (flattened order), only when that
 * slot's current key still matches `fromKey`. Never broadcasts one URL to every
 * image that happens to share a path after a bad prior save.
 */
export function replaceGallerySrcAt(
  blocks: unknown,
  mediaIndex: number,
  from: string,
  to: string,
): unknown {
  if (!Array.isArray(blocks) || mediaIndex < 0) return blocks;
  const toPath = stripMediaVersion(to).trim();
  const fromKey = mediaMatchKey(from);
  if (!toPath || !fromKey) return blocks;

  let cursor = 0;
  let touched = false;
  const next = blocks.map((block) => {
    if (!isPlainObject(block) || block.type !== "gallery" || !Array.isArray(block.images)) {
      return block;
    }
    let blockChanged = false;
    const images = block.images.map((image) => {
      const slot = cursor;
      cursor += 1;
      if (!isPlainObject(image) || typeof image.src !== "string") return image;
      if (slot !== mediaIndex) return image;
      if (mediaMatchKey(image.src) !== fromKey) return image;
      blockChanged = true;
      touched = true;
      return { ...image, src: toPath };
    });
    return blockChanged ? { ...block, images } : block;
  });
  return touched ? next : blocks;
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

/** True when flattened gallery `.src` keys already match `media` (overlapping prefix). */
export function gallerySrcsMatchMedia(blocks: unknown, media: string[]): boolean {
  const srcs = flattenGallerySrcs(blocks);
  if (!srcs.length && !media.length) return true;
  if (!srcs.length || !media.length) return false;
  const n = Math.min(srcs.length, media.length);
  for (let i = 0; i < n; i += 1) {
    if (mediaMatchKey(srcs[i]!) !== mediaMatchKey(media[i]!)) return false;
  }
  return true;
}

/**
 * Force gallery block `.src` values to follow `shared.media` by flattened index.
 * Captions stay. This is the public-page source of truth for case visuals.
 */
export function syncGallerySrcsFromMedia(blocks: unknown, media: string[]): unknown {
  if (!Array.isArray(blocks) || !media.length) return blocks;
  let cursor = 0;
  let touched = false;
  const next = blocks.map((block) => {
    if (!isPlainObject(block) || block.type !== "gallery" || !Array.isArray(block.images)) {
      return block;
    }
    let blockChanged = false;
    const images = block.images.map((image) => {
      const slot = cursor;
      cursor += 1;
      if (!isPlainObject(image)) return image;
      const nextSrc = asPath(media[slot]);
      if (!nextSrc || typeof image.src !== "string") return image;
      const cleaned = stripMediaVersion(nextSrc).trim();
      if (!cleaned || mediaMatchKey(image.src) === mediaMatchKey(cleaned)) return image;
      blockChanged = true;
      touched = true;
      return { ...image, src: cleaned };
    });
    return blockChanged ? { ...block, images } : block;
  });
  return touched ? next : blocks;
}

const COVER_BASENAME_RE = /^cover\.(mp4|webm|gif|jpe?g|png|webp)$/i;

function bannerKeys(...paths: Array<string | undefined | null>): Set<string> {
  const keys = new Set<string>();
  for (const path of paths) {
    if (!path?.trim()) continue;
    const key = mediaMatchKey(path);
    if (key) keys.add(key);
  }
  return keys;
}

function bannerBasenames(...paths: Array<string | undefined | null>): Set<string> {
  const names = new Set<string>();
  for (const path of paths) {
    if (!path?.trim()) continue;
    const base = mediaMatchKey(path).split("/").pop() ?? "";
    if (COVER_BASENAME_RE.test(base)) names.add(base.toLowerCase());
  }
  return names;
}

function isBannerMediaSrc(
  src: string,
  keys: Set<string>,
  basenames: Set<string>,
): boolean {
  const key = mediaMatchKey(src);
  if (!key) return false;
  if (keys.has(key)) return true;
  const base = key.split("/").pop()?.toLowerCase() ?? "";
  return Boolean(base) && basenames.has(base);
}

/** Drop cover / listCover from the shared media list so the banner is not also a gallery slot. */
export function stripBannerFromMediaList(
  media: string[],
  cover?: string | null,
  listCover?: string | null,
): string[] {
  const keys = bannerKeys(cover, listCover);
  const basenames = bannerBasenames(cover, listCover);
  if ((!keys.size && !basenames.size) || !media.length) return media;
  const next = media.filter((src) => !isBannerMediaSrc(src, keys, basenames));
  return next.length === media.length ? media : next;
}

/**
 * Remove cover / listCover images from gallery blocks (path-key + cover.* basename).
 * Empty gallery blocks are dropped.
 */
export function stripBannerFromGalleryBlocks(
  blocks: unknown,
  cover?: string | null,
  listCover?: string | null,
): unknown {
  if (!Array.isArray(blocks)) return blocks;
  const keys = bannerKeys(cover, listCover);
  const basenames = bannerBasenames(cover, listCover);
  if (!keys.size && !basenames.size) return blocks;

  let touched = false;
  const next: unknown[] = [];
  for (const block of blocks) {
    if (!isPlainObject(block) || block.type !== "gallery" || !Array.isArray(block.images)) {
      next.push(block);
      continue;
    }
    const images = block.images.filter((image) => {
      if (!isPlainObject(image) || typeof image.src !== "string") return true;
      return !isBannerMediaSrc(image.src, keys, basenames);
    });
    if (images.length === block.images.length) {
      next.push(block);
      continue;
    }
    touched = true;
    if (!images.length) continue;
    next.push({ ...block, images });
  }
  return touched ? next : blocks;
}

function countGalleryImages(blocks: unknown): number {
  if (!Array.isArray(blocks)) return 0;
  let total = 0;
  for (const block of blocks) {
    if (!isPlainObject(block) || block.type !== "gallery" || !Array.isArray(block.images)) continue;
    total += block.images.length;
  }
  return total;
}

/**
 * Final sanitizer for cases/body docs: cover + listCover never stay in media/galleries.
 * Call on every admin save — do not full-sync media→blocks (that re-injected listCover).
 *
 * Safety: if cover was broadcast into every gallery slot, stripping it would leave the
 * page blank. In that case keep the pre-strip galleries (heal/backup tools fix them)
 * or refill from remaining non-banner media.
 */
export function sanitizeCaseBodyBanners(doc: unknown): unknown {
  if (!isPlainObject(doc)) return doc;
  const shared = isPlainObject(doc.shared) ? doc.shared : {};
  const cover = asPath(shared.cover);
  const listCover = asPath(shared.listCover);
  const media = asPathList(shared.media);
  let cleanedMedia = stripBannerFromMediaList(media, cover, listCover);
  // All media slots were the banner (corruption) — do not persist an empty list.
  if (!cleanedMedia.length && media.length) {
    cleanedMedia = media;
  }

  const out: Record<string, unknown> = { ...doc };
  let changed = false;
  if (cleanedMedia !== media) {
    out.shared = { ...shared, media: cleanedMedia };
    changed = true;
  }

  for (const locale of locales) {
    const localeData = doc[locale];
    if (!isPlainObject(localeData)) continue;
    const beforeCount = countGalleryImages(localeData.blocks);
    let blocks = stripBannerFromGalleryBlocks(localeData.blocks, cover, listCover);
    const afterCount = countGalleryImages(blocks);

    if (beforeCount > 0 && afterCount === 0) {
      // Stripping wiped the gallery (banner was duplicated into every slot).
      if (cleanedMedia.length && cleanedMedia !== media) {
        blocks = syncGallerySrcsFromMedia(localeData.blocks, cleanedMedia);
      } else {
        // Keep pre-strip blocks rather than publishing an empty case page.
        continue;
      }
    }

    if (blocks === localeData.blocks) continue;
    out[locale] = { ...localeData, blocks };
    changed = true;
  }
  return changed ? out : doc;
}

/**
 * When a cover or gallery file is replaced, copy that new URL into the
 * blocks and body text that the public page actually renders.
 */
export function applyCaseMediaEdits<T extends object>(prev: T | undefined, next: T): T {
  if (!prev) return next;
  const previous = prev as MediaCarrier;
  const incoming = next as MediaCarrier;
  const coverPairs: Array<[string, string]> = [];
  for (const [from, to] of [
    [asPath(previous.cover), asPath(incoming.cover)],
    [asPath(previous.listCover), asPath(incoming.listCover)],
  ] as const) {
    if (from && to && mediaMatchKey(from) !== mediaMatchKey(to)) coverPairs.push([from, to]);
  }

  const prevMedia = asPathList(previous.media);
  const nextMedia = asPathList(incoming.media);
  const mediaChanges: Array<{ index: number; from: string; to: string }> = [];
  const count = Math.max(prevMedia.length, nextMedia.length);
  for (let index = 0; index < count; index += 1) {
    const from = prevMedia[index];
    const to = nextMedia[index];
    if (!from || !to || mediaMatchKey(from) === mediaMatchKey(to)) continue;
    mediaChanges.push({ index, from, to });
  }

  const cover = asPath(incoming.cover);
  const listCover = asPath(incoming.listCover);
  let media = stripBannerFromMediaList(nextMedia, cover, listCover);
  let blocks = incoming.blocks;
  let body = incoming.body;
  // Cover/listCover must NOT rewrite gallery `.src` — only body [IMG]/[VID] tags.
  for (const [from, to] of coverPairs) {
    body = replaceMediaSrc(body, from, to);
  }
  for (const { from, to } of mediaChanges) {
    body = replaceMediaSrc(body, from, to);
  }
  // Only patch the slots that actually changed — never full media→gallery sync
  // (full sync re-injected listCover/cover as gallery[0] when strip missed a path).
  for (const { index, from, to } of mediaChanges) {
    const fromKey = mediaMatchKey(from);
    const coverKey = cover ? mediaMatchKey(cover) : "";
    const listKey = listCover ? mediaMatchKey(listCover) : "";
    if (fromKey && (fromKey === coverKey || fromKey === listKey)) continue;
    const toKey = mediaMatchKey(to);
    if (toKey && (toKey === coverKey || toKey === listKey)) continue;
    blocks = replaceGallerySrcAt(blocks, index, from, to);
  }
  blocks = stripBannerFromGalleryBlocks(blocks, cover, listCover);
  media = stripBannerFromMediaList(media, cover, listCover);
  if (
    blocks === incoming.blocks &&
    body === incoming.body &&
    media === nextMedia
  ) {
    return next;
  }
  return { ...next, media, blocks, body } as T;
}

/** Same rewrite for cases/body/{slug}, where media lives on `shared`. */
export function applyBodyDocMediaEdits(prev: unknown, next: unknown): unknown {
  if (!isPlainObject(prev) || !isPlainObject(next)) return next;
  const prevShared = isPlainObject(prev.shared) ? prev.shared : {};
  const nextShared = isPlainObject(next.shared) ? next.shared : {};
  const coverPairs: Array<[string, string]> = [];
  for (const [from, to] of [
    [asPath(prevShared.cover), asPath(nextShared.cover)],
    [asPath(prevShared.listCover), asPath(nextShared.listCover)],
  ] as const) {
    if (from && to && mediaMatchKey(from) !== mediaMatchKey(to)) coverPairs.push([from, to]);
  }

  const prevMedia = asPathList(prevShared.media);
  const nextMedia = asPathList(nextShared.media);
  const mediaChanges: Array<{ index: number; from: string; to: string }> = [];
  const count = Math.max(prevMedia.length, nextMedia.length);
  for (let index = 0; index < count; index += 1) {
    const from = prevMedia[index];
    const to = nextMedia[index];
    if (!from || !to || mediaMatchKey(from) === mediaMatchKey(to)) continue;
    mediaChanges.push({ index, from, to });
  }

  const cover = asPath(nextShared.cover);
  const listCover = asPath(nextShared.listCover);
  const coverKey = cover ? mediaMatchKey(cover) : "";
  const listKey = listCover ? mediaMatchKey(listCover) : "";
  let out: Record<string, unknown> = { ...next };
  let changed = false;

  for (const locale of locales) {
    const localeData = next[locale];
    if (!isPlainObject(localeData)) continue;
    let blocks = localeData.blocks;
    let body = localeData.body;
    for (const [from, to] of coverPairs) {
      body = replaceMediaSrc(body, from, to);
    }
    for (const { index, from, to } of mediaChanges) {
      body = replaceMediaSrc(body, from, to);
      const fromKey = mediaMatchKey(from);
      const toKey = mediaMatchKey(to);
      if (fromKey && (fromKey === coverKey || fromKey === listKey)) continue;
      if (toKey && (toKey === coverKey || toKey === listKey)) continue;
      blocks = replaceGallerySrcAt(blocks, index, from, to);
    }
    if (blocks === localeData.blocks && body === localeData.body) continue;
    out[locale] = { ...localeData, blocks, body };
    changed = true;
  }

  // Always strip banners last — even when no media slot changed.
  const sanitized = sanitizeCaseBodyBanners(out);
  if (sanitized !== out) return sanitized;
  return changed ? out : next;
}
