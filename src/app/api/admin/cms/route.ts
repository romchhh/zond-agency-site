import { revalidatePath } from "next/cache";
import { createCmsPage } from "@/cms/create-page";
import type { CreatePageType } from "@/cms/page-types";
import { getCmsDocMeta, getCmsRegistry } from "@/cms/registry";
import { seedCmsFromCode } from "@/cms/seed";
import { listCmsDocIds, readCmsDoc, readMediaVersion, writeCmsDoc } from "@/cms/store";
import { syncBlogBodyIntoCatalogs } from "@/cms/sync-blog-catalogs";
import { syncCaseBodyIntoCatalogs } from "@/cms/sync-case-catalogs";
import { applyBodyDocMediaEdits, applyCaseMediaEdits } from "@/lib/admin/media-captions";
import { fanOutBlogBodyMedia, fanOutLocaleMapMedia } from "@/lib/admin/sync-shared-media";
import { adminJson, requireAdminSession } from "@/lib/admin/http";
import type { Locale } from "@/i18n/config";
import type { CaseItem } from "@/i18n/cases/types";

function bustPublicCache() {
  try {
    revalidatePath("/", "layout");
    revalidatePath("/uk", "layout");
    revalidatePath("/en", "layout");
    revalidatePath("/ru", "layout");
  } catch (error) {
    console.error("cms: revalidate failed", error);
  }
}

export async function GET(request: Request) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const id = url.searchParams.get("id");

  if (!id) {
    const registry = getCmsRegistry();
    const existing = new Set(await listCmsDocIds());
    return adminJson({
      ok: true,
      docs: registry.map((doc) => ({
        ...doc,
        seeded: existing.has(doc.id),
      })),
    });
  }

  const meta = getCmsDocMeta(id);
  if (!meta) {
    return adminJson({ ok: false, error: "unknown_doc" }, { status: 404 });
  }

  const data = await readCmsDoc(id);
  return adminJson({ ok: true, meta, data, seeded: data !== null });
}

export async function PUT(request: Request) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  let body: { id?: string; data?: unknown };
  try {
    body = (await request.json()) as { id?: string; data?: unknown };
  } catch {
    return adminJson({ ok: false, error: "bad_request" }, { status: 400 });
  }

  const id = body.id?.trim();
  if (!id || body.data === undefined) {
    return adminJson({ ok: false, error: "bad_request" }, { status: 400 });
  }

  const meta = getCmsDocMeta(id);
  if (!meta) {
    return adminJson({ ok: false, error: "unknown_doc" }, { status: 404 });
  }

  let data: unknown = body.data;
  if (id.startsWith("cases/catalog/") && Array.isArray(data)) {
    const prev = await readCmsDoc<CaseItem[]>(id);
    if (Array.isArray(prev)) {
      const prevBySlug = new Map(prev.map((item) => [item.slug, item]));
      data = data.map((item) => {
        if (!item || typeof item !== "object") return item;
        const slug = "slug" in item && typeof item.slug === "string" ? item.slug : "";
        return applyCaseMediaEdits(prevBySlug.get(slug), item);
      });
    }
  }
  if (id.startsWith("cases/body/")) {
    const prev = await readCmsDoc(id);
    data = applyBodyDocMediaEdits(prev, data);
  }

  if (id.match(/^services\/[^/]+\/page$/) || id.startsWith("text-services/")) {
    data = fanOutLocaleMapMedia(data, "uk");
  }

  if (id.startsWith("blog/body/")) {
    data = fanOutBlogBodyMedia(data, "uk");
  }

  await writeCmsDoc(id, data);

  if (id.startsWith("cases/body/")) {
    const slug = id.slice("cases/body/".length);
    await syncCaseBodyIntoCatalogs(slug, data as never);
  }

  if (id.startsWith("cases/catalog/")) {
    const locale = id.slice("cases/catalog/".length) as Locale;
    if (locale === "uk" || locale === "en" || locale === "ru") {
      const { syncCatalogMediaCaptions } = await import("@/lib/admin/sync-media-captions");
      await syncCatalogMediaCaptions(locale, data as never);
    }
  }

  if (id.startsWith("blog/body/")) {
    const slug = id.slice("blog/body/".length);
    await syncBlogBodyIntoCatalogs(slug, data as never);
  }

  bustPublicCache();
  return adminJson({ ok: true, mediaVersion: readMediaVersion() });
}

export async function POST(request: Request) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  let body: {
    action?: string;
    type?: CreatePageType;
    slug?: string;
    titles?: Partial<Record<Locale, string>>;
  } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    // empty body ok for seed
  }

  if (!body.action || body.action === "seed") {
    const result = await seedCmsFromCode();
    bustPublicCache();
    return adminJson({ ok: true, ...result });
  }

  if (body.action === "create") {
    try {
      const result = await createCmsPage({
        type: body.type as CreatePageType,
        slug: body.slug ?? "",
        titles: body.titles ?? {},
      });
      bustPublicCache();
      return adminJson({ ok: true, ...result });
    } catch (error) {
      const message = error instanceof Error ? error.message : "create_failed";
      const status =
        message === "already_exists" || message === "invalid_slug" ? 400 : 500;
      return adminJson({ ok: false, error: message }, { status });
    }
  }

  return adminJson({ ok: false, error: "unsupported" }, { status: 400 });
}
