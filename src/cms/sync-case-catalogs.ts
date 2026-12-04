import { locales, type Locale } from "@/i18n/config";
import { getCaseCatalogFallback } from "@/cms/seed";
import { mergeCaseCatalogWithFallback } from "@/cms/integrity";
import { readCmsDoc, writeCmsDoc } from "@/cms/store";
import type { CaseItem } from "@/i18n/cases/types";

type CaseBodyDoc = {
  shared: Pick<CaseItem, "slug" | "cover" | "listCover" | "media" | "theme" | "mediaCaptions">;
} & Partial<
  Record<
    Locale,
    Pick<
      CaseItem,
      "title" | "description" | "tagline" | "serviceTag" | "body" | "blocks" | "cardDescription"
    >
  >
>;

/** Prefer CMS catalog; empty/missing → full TypeScript catalog (never sync into []). */
export async function readCaseCatalog(locale: Locale): Promise<CaseItem[]> {
  const fromCms = await readCmsDoc<CaseItem[]>(`cases/catalog/${locale}`);
  return mergeCaseCatalogWithFallback(fromCms, getCaseCatalogFallback(locale));
}

/** After saving cases/body/{slug}, upsert that slug and always persist a full merged catalog. */
export async function syncCaseBodyIntoCatalogs(slug: string, body: CaseBodyDoc): Promise<void> {
  for (const locale of locales) {
    const localeFields = body[locale];
    if (!localeFields) continue;
    const catalog = await readCaseCatalog(locale);
    const nextItem: CaseItem = {
      ...body.shared,
      ...localeFields,
    };
    const index = catalog.findIndex((item) => item.slug === slug);
    if (index >= 0) catalog[index] = nextItem;
    else catalog.push(nextItem);
    // Write merged full catalog so disk never holds a 1–2 item partial list.
    const merged = mergeCaseCatalogWithFallback(catalog, getCaseCatalogFallback(locale));
    await writeCmsDoc(`cases/catalog/${locale}`, merged, {
      bumpMedia: false,
      allowDestructive: true, // size may change when healing; never empty
    });
  }
}
