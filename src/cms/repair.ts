import { PUBLISHED_CASE_SLUGS_FOR_CMS } from "@/cms/case-slugs";
import { buildCaseBodyDoc, getCaseCatalogFallback } from "@/cms/seed";
import { isUsableCaseBody, mergeCaseCatalogWithFallback } from "@/cms/integrity";
import { cmsDocExists, readCmsDoc, writeCmsDoc } from "@/cms/store";
import { locales, type Locale } from "@/i18n/config";
import type { CaseItem } from "@/i18n/cases/types";

export type CmsRepairResult = {
  repaired: string[];
  skipped: string[];
  count: number;
};

let repairInFlight: Promise<CmsRepairResult> | null = null;
let lastRepairAt = 0;
const REPAIR_COOLDOWN_MS = 30_000;

/**
 * Heal a broken/partial CMS store after deploy without wiping admin edits.
 * - Ensures cases/published
 * - Rewrites catalogs as merge(CMS, code) so no cases disappear
 * - Fills missing/corrupt case bodies from code
 */
export async function repairCmsStore(): Promise<CmsRepairResult> {
  const repaired: string[] = [];
  const skipped: string[] = [];

  // Published list
  const published = await readCmsDoc<string[]>("cases/published");
  if (!Array.isArray(published) || published.length === 0) {
    await writeCmsDoc("cases/published", [...PUBLISHED_CASE_SLUGS_FOR_CMS], {
      bumpMedia: false,
      allowDestructive: true,
    });
    repaired.push("cases/published");
  } else {
    skipped.push("cases/published");
  }

  // Catalogs: always persist merged full list (CMS edits kept, gaps filled from code)
  for (const locale of locales) {
    const id = `cases/catalog/${locale}`;
    const fallback = getCaseCatalogFallback(locale);
    const fromCms = await readCmsDoc<CaseItem[]>(id);
    const merged = mergeCaseCatalogWithFallback(fromCms, fallback);
    const needsRewrite =
      !Array.isArray(fromCms) ||
      fromCms.length === 0 ||
      fromCms.length < fallback.length ||
      merged.length !== fromCms.length;
    if (needsRewrite) {
      await writeCmsDoc(id, merged, {
        bumpMedia: false,
        allowDestructive: true,
        skipBackup: !fromCms,
      });
      repaired.push(id);
    } else {
      skipped.push(id);
    }
  }

  // Case bodies: fill missing / unusable from code (never overwrite healthy docs)
  for (const slug of PUBLISHED_CASE_SLUGS_FOR_CMS) {
    const id = `cases/body/${slug}`;
    const existing = await readCmsDoc(id);
    if (isUsableCaseBody(existing)) {
      skipped.push(id);
      continue;
    }
    const fromCode = buildCaseBodyDoc(slug);
    if (!fromCode) {
      skipped.push(id);
      continue;
    }
    await writeCmsDoc(id, fromCode, {
      bumpMedia: false,
      allowDestructive: true,
      skipBackup: !cmsDocExists(id),
    });
    repaired.push(id);
  }

  return { repaired, skipped, count: repaired.length };
}

/** Deduped + cooldown so admin layout / concurrent requests don't thrash disk. */
export async function ensureCmsRepaired(): Promise<CmsRepairResult> {
  const now = Date.now();
  if (repairInFlight) return repairInFlight;
  if (now - lastRepairAt < REPAIR_COOLDOWN_MS) {
    return { repaired: [], skipped: ["cooldown"], count: 0 };
  }
  repairInFlight = repairCmsStore()
    .then((result) => {
      lastRepairAt = Date.now();
      return result;
    })
    .finally(() => {
      repairInFlight = null;
    });
  return repairInFlight;
}

export async function ensureCaseBody(slug: string): Promise<unknown | null> {
  const id = `cases/body/${slug}`;
  const existing = await readCmsDoc(id);
  if (isUsableCaseBody(existing)) return existing;
  const fromCode = buildCaseBodyDoc(slug);
  if (!fromCode) return null;
  await writeCmsDoc(id, fromCode, {
    bumpMedia: false,
    allowDestructive: true,
    skipBackup: !cmsDocExists(id),
  });
  // Keep catalog in sync with healed body (merge, never shrink).
  const { syncCaseBodyIntoCatalogs } = await import("@/cms/sync-case-catalogs");
  await syncCaseBodyIntoCatalogs(slug, fromCode as never);
  return fromCode;
}

export type { Locale };
