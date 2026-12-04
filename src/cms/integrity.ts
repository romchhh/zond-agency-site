import type { Locale } from "@/i18n/config";
import type { CaseItem } from "@/i18n/cases/types";

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** Empty object / empty array / nullish — never a valid replace for existing content. */
export function isEmptyCmsPayload(data: unknown): boolean {
  if (data == null) return true;
  if (Array.isArray(data)) return data.length === 0;
  if (isPlainObject(data)) return Object.keys(data).length === 0;
  if (typeof data === "string") return data.trim().length === 0;
  return false;
}

export function isUsableCaseBody(data: unknown): boolean {
  if (!isPlainObject(data)) return false;
  const shared = data.shared;
  const hasShared = isPlainObject(shared) && typeof shared.slug === "string";
  const hasLocale =
    isPlainObject(data.uk) || isPlainObject(data.en) || isPlainObject(data.ru);
  return hasShared && hasLocale;
}

/**
 * Merge CMS catalog over code fallback. CMS wins per slug; fallback fills gaps.
 * Never drops fallback cases just because CMS is partial.
 */
export function mergeCaseCatalogWithFallback(
  fromCms: CaseItem[] | null | undefined,
  fallback: CaseItem[],
): CaseItem[] {
  if (!Array.isArray(fromCms) || fromCms.length === 0) {
    return fallback.map((item) => ({ ...item }));
  }
  const bySlug = new Map(
    fromCms.filter((item) => item?.slug).map((item) => [item.slug, item]),
  );
  const merged: CaseItem[] = [];
  const seen = new Set<string>();
  for (const item of fallback) {
    merged.push({ ...(bySlug.get(item.slug) ?? item) });
    seen.add(item.slug);
  }
  for (const item of fromCms) {
    if (!item?.slug || seen.has(item.slug)) continue;
    merged.push({ ...item });
    seen.add(item.slug);
  }
  return merged;
}

/**
 * Block writes that would erase existing content (empty body, empty catalog, etc.).
 * Returns an error message or null if OK.
 */
export function destructiveWriteReason(
  docId: string,
  previous: unknown,
  next: unknown,
): string | null {
  if (previous == null) return null;
  if (isEmptyCmsPayload(next) && !isEmptyCmsPayload(previous)) {
    return `refusing_empty_overwrite:${docId}`;
  }

  if (docId.startsWith("cases/body/")) {
    if (isUsableCaseBody(previous) && !isUsableCaseBody(next)) {
      return `refusing_invalid_case_body:${docId}`;
    }
  }

  if (docId.startsWith("cases/catalog/")) {
    if (!Array.isArray(next)) return `refusing_non_array_catalog:${docId}`;
    if (Array.isArray(previous) && previous.length >= 5 && next.length < Math.max(3, previous.length * 0.4)) {
      return `refusing_catalog_shrink:${docId}`;
    }
  }

  if (docId === "cases/published") {
    if (!Array.isArray(next)) return `refusing_non_array_published:${docId}`;
    if (Array.isArray(previous) && previous.length > 0 && next.length === 0) {
      return `refusing_empty_published:${docId}`;
    }
  }

  return null;
}

export function localeFromCatalogId(docId: string): Locale | null {
  const m = docId.match(/^cases\/catalog\/(uk|en|ru)$/);
  return m ? (m[1] as Locale) : null;
}
