import PageJsonLd from "@/components/PageJsonLd";
import type { Dictionary } from "@/i18n/dictionary";
import type { Locale } from "@/i18n/config";
import { getServiceMeta, type ServiceSlug } from "@/i18n/services";
import { getServiceMenuTitle } from "@/i18n/services-index";
import { getServiceDetailPath, getServiceIndexPath } from "@/i18n/routing";
import { resolvePageCopy } from "@/lib/json-ld";
import { servicePrices } from "@/lib/service-prices";

type ServicePageSchemaProps = {
  locale: Locale;
  dictionary: Dictionary;
  slug: ServiceSlug;
};

export default function ServicePageSchema({
  locale,
  dictionary,
  slug,
}: ServicePageSchemaProps) {
  const pathname = getServiceDetailPath(locale, slug);
  const servicesPath = getServiceIndexPath(locale);
  const menuTitle = getServiceMenuTitle(locale, slug);
  const meta = resolvePageCopy(pathname, getServiceMeta(locale, slug));
  // uk and ru only
  const price = locale === "en" ? undefined : servicePrices[slug];

  return (
    <PageJsonLd
      locale={locale}
      pathname={pathname}
      name={meta.title}
      description={meta.description}
      breadcrumbs={[
        { name: dictionary.nav.services, path: servicesPath },
        { name: menuTitle, path: pathname },
      ]}
      service={price ? { name: menuTitle, price } : undefined}
    />
  );
}
