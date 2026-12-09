import { readCmsDocSync } from "@/cms/store";

function normalizeSlugs(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const slugs = value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
  return slugs.length > 0 ? slugs : null;
}

/**
 * Optional CMS override for which cases appear on a service page.
 * Stored as root-level `caseSlugs` on `services/{slug}/page` or `text-services/{slug}`.
 * `null` = keep automatic category matching.
 */
export function getServiceCaseSlugs(serviceSlug: string): string[] | null {
  const pageDoc = readCmsDocSync<Record<string, unknown>>(`services/${serviceSlug}/page`);
  const fromPage = normalizeSlugs(pageDoc?.caseSlugs);
  if (fromPage) return fromPage;

  const textDoc = readCmsDocSync<Record<string, unknown>>(`text-services/${serviceSlug}`);
  return normalizeSlugs(textDoc?.caseSlugs);
}
