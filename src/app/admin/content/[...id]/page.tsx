import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminContentEditor } from "@/components/admin/AdminContentEditor";
import { getCmsDocMeta } from "@/cms/registry";
import { readCmsDoc } from "@/cms/store";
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

  let data = await readCmsDoc(id);
  if (!data && id.startsWith("blog/body/")) {
    const slug = id.slice("blog/body/".length);
    data = await loadBlogBodyFromCatalogs(slug);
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
