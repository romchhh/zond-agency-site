import { adminJson, requireAdminSession } from "@/lib/admin/http";
import { getServiceCaseSlugs } from "@/cms/service-case-slugs";
import { getCases } from "@/i18n/cases";
import { getServiceAutoCaseSlugs } from "@/i18n/projects";
import { isServiceSlug } from "@/i18n/services";

export async function GET(request: Request) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const slug = new URL(request.url).searchParams.get("slug")?.trim() ?? "";
  if (!slug || !isServiceSlug(slug)) {
    return adminJson({ ok: false, error: "bad_slug" }, { status: 400 });
  }

  const cases = getCases("uk");
  const bySlug = new Map(
    cases.map((item) => [
      item.slug,
      {
        slug: item.slug,
        title: item.title,
        cardSrc: item.listCover || item.cover || "",
      },
    ]),
  );

  const saved = getServiceCaseSlugs(slug);
  const auto = getServiceAutoCaseSlugs(slug);
  const active = saved ?? auto;

  return adminJson({
    ok: true,
    slug,
    mode: saved ? "custom" : "auto",
    savedSlugs: saved ?? [],
    autoSlugs: auto,
    items: active
      .map((itemSlug) => bySlug.get(itemSlug))
      .filter((item): item is NonNullable<typeof item> => Boolean(item)),
    catalog: cases.map((item) => ({
      slug: item.slug,
      title: item.title,
      cardSrc: item.listCover || item.cover || "",
    })),
  });
}
