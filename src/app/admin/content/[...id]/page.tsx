import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminContentEditor } from "@/components/admin/AdminContentEditor";
import { getCmsDocMeta } from "@/cms/registry";
import { buildCaseBodyDoc } from "@/cms/seed";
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

/** CMS JSON is gitignored — empty on fresh deploy. Bootstrap from code once. */
async function bootstrapMissingDoc(id: string): Promise<unknown | null> {
  if (id.startsWith("cases/body/")) {
    const slug = id.slice("cases/body/".length);
    const fromCode = buildCaseBodyDoc(slug);
    if (!fromCode) return null;
    await writeCmsDoc(id, fromCode);
    return fromCode;
  }
  if (id.startsWith("blog/body/")) {
    const slug = id.slice("blog/body/".length);
    const fromCatalogs = await loadBlogBodyFromCatalogs(slug);
    if (!fromCatalogs || !Object.keys(fromCatalogs).length) return null;
    await writeCmsDoc(id, fromCatalogs);
    return fromCatalogs;
  }
  return null;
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
  if (!data) {
    data = await bootstrapMissingDoc(id);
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
