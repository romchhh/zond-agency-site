import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminContentEditor } from "@/components/admin/AdminContentEditor";
import { getCmsDocMeta } from "@/cms/registry";
import { ensureCaseBody, ensureCmsRepaired } from "@/cms/repair";
import { isUsableCaseBody } from "@/cms/integrity";
import { readCmsDoc, writeCmsDoc } from "@/cms/store";
import { locales, type Locale } from "@/i18n/config";
import type { BlogPost } from "@/i18n/blog/types";

export const dynamic = "force-dynamic";

async function loadBlogBodyFromCatalogs(slug: string) {
  const body: Partial<Record<Locale, BlogPost>> = {};
  for (const locale of locales) {
    const catalog = (await readCmsDoc<BlogPost[]>(`blog/posts/${locale}`)) ?? [];
    const post = catalog.find((item) => item.slug === slug);
    if (post) body[locale] = { ...post, slug };
  }
  return body;
}

export default async function AdminContentDocPage({
  params,
}: {
  params: Promise<{ id: string[] }>;
}) {
  const { id: parts } = await params;
  const id = parts.map(decodeURIComponent).join("/");
  const meta = getCmsDocMeta(id);
  if (!meta) notFound();

  // Heal partial catalogs / missing bodies after deploy (non-destructive).
  await ensureCmsRepaired();

  let data = await readCmsDoc(id);
  if (id.startsWith("cases/body/")) {
    const slug = id.slice("cases/body/".length);
    if (!isUsableCaseBody(data)) {
      data = await ensureCaseBody(slug);
    }
  } else if (!data && id.startsWith("blog/body/")) {
    const slug = id.slice("blog/body/".length);
    const fromCatalogs = await loadBlogBodyFromCatalogs(slug);
    if (fromCatalogs && Object.keys(fromCatalogs).length) {
      await writeCmsDoc(id, fromCatalogs, { bumpMedia: false });
      data = fromCatalogs;
    }
  }

  return (
    <>
      <h1 className="admin-page-title">{meta.title}</h1>
      <Suspense fallback={<p className="admin-muted">Завантаження редактора…</p>}>
        <AdminContentEditor meta={meta} initialData={data ?? {}} />
      </Suspense>
    </>
  );
}
