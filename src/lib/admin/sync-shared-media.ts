import { locales, type Locale } from "@/i18n/config";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isMediaKey(key: string): boolean {
  return /^(src|image|photo|cover|listCover|heroImage|poster|logo|icon|url)$/i.test(key);
}

function looksLikeMediaPath(value: string): boolean {
  if (!value.trim()) return false;
  return (
    /\.(png|jpe?g|webp|gif|svg|avif|mp4|webm)(\?|$)/i.test(value) ||
    value.startsWith("/assets/") ||
    value.startsWith("/uploads/") ||
    value.startsWith("/services/") ||
    value.startsWith("media/")
  );
}

/** Copy media-looking string fields from `source` onto `target` (deep). */
export function overlaySharedMedia(target: unknown, source: unknown): unknown {
  if (typeof source === "string" && looksLikeMediaPath(source)) {
    return source;
  }
  if (Array.isArray(source) && Array.isArray(target)) {
    const max = Math.max(source.length, target.length);
    const next: unknown[] = [];
    for (let i = 0; i < max; i += 1) {
      if (i >= source.length) {
        next.push(target[i]);
        continue;
      }
      if (i >= target.length) {
        next.push(source[i]);
        continue;
      }
      const s = source[i];
      const t = target[i];
      if (typeof s === "string" && looksLikeMediaPath(s)) next.push(s);
      else if (isPlainObject(s) && isPlainObject(t)) next.push(overlaySharedMedia(t, s));
      else next.push(t);
    }
    return next;
  }
  if (isPlainObject(source) && isPlainObject(target)) {
    const next: Record<string, unknown> = { ...target };
    for (const [key, sVal] of Object.entries(source)) {
      if (!(key in target)) {
        if (isMediaKey(key) || (typeof sVal === "string" && looksLikeMediaPath(sVal))) {
          next[key] = sVal;
        }
        continue;
      }
      const tVal = target[key];
      if (typeof sVal === "string" && (isMediaKey(key) || looksLikeMediaPath(sVal))) {
        next[key] = sVal;
        continue;
      }
      next[key] = overlaySharedMedia(tVal, sVal);
    }
    return next;
  }
  return target;
}

/**
 * Fan-out media from one locale bucket onto the others.
 * Keeps per-locale text; overwrites media paths everywhere.
 */
export function fanOutLocaleMapMedia(
  doc: unknown,
  sourceLocale: Locale = "uk",
): unknown {
  if (!isPlainObject(doc)) return doc;
  const source = doc[sourceLocale];
  if (!isPlainObject(source)) return doc;
  const next: Record<string, unknown> = { ...doc };
  for (const locale of locales) {
    if (locale === sourceLocale) continue;
    const localeData = doc[locale];
    if (!isPlainObject(localeData)) {
      next[locale] = structuredClone(source);
      continue;
    }
    next[locale] = overlaySharedMedia(localeData, source);
  }
  return next;
}

const MEDIA_TAG_RE = /\[(IMG|VID):\s*([^\]]+)\]/gi;

/** Ensure cover + media tags from the source locale apply to every blog locale. */
export function fanOutBlogBodyMedia(doc: unknown, sourceLocale: Locale = "uk"): unknown {
  if (!isPlainObject(doc)) return doc;
  const source = doc[sourceLocale];
  if (!isPlainObject(source)) return doc;
  const cover = typeof source.cover === "string" ? source.cover : "";
  const sourceBody = typeof source.body === "string" ? source.body : "";
  const sourceTags = [...sourceBody.matchAll(MEDIA_TAG_RE)].map((m) => m[0]);

  const next: Record<string, unknown> = { ...doc };
  for (const locale of locales) {
    const localeData = isPlainObject(doc[locale]) ? { ...(doc[locale] as Record<string, unknown>) } : {};
    if (cover) localeData.cover = cover;
    if (typeof localeData.body === "string" && sourceTags.length) {
      let body = localeData.body as string;
      const localeTags = [...body.matchAll(MEDIA_TAG_RE)];
      localeTags.forEach((match, index) => {
        const replacement = sourceTags[index];
        if (replacement) body = body.replace(match[0], replacement);
      });
      localeData.body = body;
    }
    if (!localeData.slug && typeof source.slug === "string") localeData.slug = source.slug;
    next[locale] = localeData;
  }
  return next;
}

export function fanOutDictionaryMedia(
  dictionaries: Partial<Record<Locale, Record<string, unknown>>>,
  sourceLocale: Locale = "uk",
): Partial<Record<Locale, Record<string, unknown>>> {
  const source = dictionaries[sourceLocale];
  if (!source) return dictionaries;
  const next = { ...dictionaries };
  for (const locale of locales) {
    if (locale === sourceLocale) continue;
    const localeData = dictionaries[locale];
    if (!localeData) continue;
    next[locale] = overlaySharedMedia(localeData, source) as Record<string, unknown>;
  }
  return next;
}
