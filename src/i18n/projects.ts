import { getServiceCaseSlugs } from "@/cms/service-case-slugs";
import type { ProjectItem } from "@/i18n/dictionary";
import type { Locale } from "@/i18n/config";
import { getCases } from "@/i18n/cases";
import {
  getCaseCategories,
  type CaseCategory,
} from "@/i18n/cases/categories";
import { getCaseDetailPath } from "@/i18n/routing";
import type { ServiceSlug } from "@/i18n/services";

const SERVICE_CASE_CATEGORIES: Record<ServiceSlug, CaseCategory[]> = {
  branding: ["branding"],
  logo: ["branding"],
  identity: ["branding"],
  brandbook: ["branding"],
  rebranding: ["branding"],
  "brand-character": ["branding"],
  packaging: ["packaging"],
  smm: ["smm"],
  graphics: ["graphic"],
  illustration: ["graphic"],
  "web-development": ["web"],
  positioning: ["strategy"],
  naming: ["strategy", "branding"],
  communication: ["strategy"],
  "marketing-360": ["strategy", "smm"],
  "influence-marketing": ["strategy", "smm"],
  "marketing-research": ["strategy"],
  "motion-design": ["graphic", "smm"],
  "brand-audit": ["branding", "strategy"],
  "brand-voice": ["strategy"],
  "font-design": ["branding"],
  presentations: ["graphic", "strategy"],
  labels: ["packaging"],
  catalogs: ["graphic", "packaging"],
  infographics: ["graphic"],
};

function toProjectItem(
  locale: Locale,
  caseItem: ReturnType<typeof getCases>[number],
): ProjectItem {
  const image = caseItem.listCover ?? caseItem.cover;
  const isVideo = image.endsWith(".mp4") || image.endsWith(".webm");

  return {
    title: caseItem.title,
    description: caseItem.cardDescription ?? caseItem.description,
    image,
    poster: isVideo ? caseItem.cover : undefined,
    href: getCaseDetailPath(locale, caseItem.slug),
  };
}

export function getProjects(locale: Locale): ProjectItem[] {
  return getCases(locale).slice(0, 6).map((caseItem) => toProjectItem(locale, caseItem));
}

/** Slugs currently shown when CMS has no explicit `caseSlugs` override. */
export function getServiceAutoCaseSlugs(service: ServiceSlug): string[] {
  const cases = getCases("uk");
  const categories = SERVICE_CASE_CATEGORIES[service] ?? [];
  const matched = cases.filter((item) =>
    getCaseCategories(item.slug).some((category) => categories.includes(category)),
  );
  return (matched.length > 0 ? matched : cases).slice(0, 4).map((item) => item.slug);
}

export function getServiceProjects(
  locale: Locale,
  service: ServiceSlug,
): ProjectItem[] {
  const cases = getCases(locale);
  const bySlug = new Map(cases.map((item) => [item.slug, item]));
  const cmsSlugs = getServiceCaseSlugs(service);
  const slugs = cmsSlugs ?? getServiceAutoCaseSlugs(service);

  return slugs
    .map((slug) => bySlug.get(slug))
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .map((caseItem) => toProjectItem(locale, caseItem));
}
