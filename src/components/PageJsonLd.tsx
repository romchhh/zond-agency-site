import type { Locale } from "@/i18n/config";
import {
  articleJsonLd,
  breadcrumbListJsonLd,
  type JsonLdArticle,
  type JsonLdBreadcrumb,
  serviceJsonLd,
  webPageJsonLd,
} from "@/lib/json-ld";
import type { ServicePrice } from "@/lib/service-prices";

type PageJsonLdProps = {
  locale: Locale;
  pathname: string;
  name: string;
  description: string;
  breadcrumbs?: JsonLdBreadcrumb[];
  article?: JsonLdArticle;
  service?: { name: string; price: ServicePrice };
};

function JsonLdScript({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}

export default function PageJsonLd({
  locale,
  pathname,
  name,
  description,
  breadcrumbs,
  article,
  service,
}: PageJsonLdProps) {
  return (
    <>
      <JsonLdScript data={webPageJsonLd(locale, pathname, name, description)} />
      {breadcrumbs && breadcrumbs.length > 0 ? (
        <JsonLdScript data={breadcrumbListJsonLd(locale, breadcrumbs)} />
      ) : null}
      {article ? <JsonLdScript data={articleJsonLd(locale, article)} /> : null}
      {service ? (
        <JsonLdScript
          data={serviceJsonLd(locale, pathname, service.name, description, service.price)}
        />
      ) : null}
    </>
  );
}
