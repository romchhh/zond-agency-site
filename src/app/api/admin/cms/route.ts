import { revalidatePath } from "next/cache";
import { createCmsPage } from "@/cms/create-page";
import type { CreatePageType } from "@/cms/page-types";
import { getCmsDocMeta, getCmsRegistry } from "@/cms/registry";
import { buildCaseBodyDoc, seedCmsFromCode } from "@/cms/seed";
import {
  bumpMediaVersion,
  listCmsDocIds,
  readCmsDoc,
  readMediaVersion,
  writeCmsDoc,
} from "@/cms/store";
import { syncBlogBodyIntoCatalogs } from "@/cms/sync-blog-catalogs";
import { syncCaseBodyIntoCatalogs } from "@/cms/sync-case-catalogs";
import {
  applyBodyDocMediaEdits,
  applyCaseMediaEdits,
  sanitizeCaseBodyBanners,
} from "@/lib/admin/media-captions";
import { fanOutBlogBodyMedia, fanOutLocaleMapMedia } from "@/lib/admin/sync-shared-media";
import { adminJson, requireAdminSession } from "@/lib/admin/http";
import type { Locale } from "@/i18n/config";
import type { CaseItem } from "@/i18n/cases/types";

/** Only bump when asset URLs may have changed — not on every catalog/text save (flicker). */
function shouldBumpMediaOnSave(id: string): boolean {
  return (
    id.startsWith("cases/body/") ||
    id.startsWith("blog/body/") ||
    Boolean(id.match(/^services\/[^/]+\/page$/)) ||
    id.startsWith("text-services/")
  );
}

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

  let data = await readCmsDoc(id);
  if (id.startsWith("cases/body/")) {
    const { ensureCaseBody } = await import("@/cms/repair");
    const slug = id.slice("cases/body/".length);
    data = (await ensureCaseBody(slug)) ?? data;
  }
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
    data = sanitizeCaseBodyBanners(applyBodyDocMediaEdits(prev, data));
  }

  if (id.match(/^services\/[^/]+\/page$/) || id.startsWith("text-services/")) {
    data = fanOutLocaleMapMedia(data, "uk");
  }

  if (id.startsWith("blog/body/")) {
    data = fanOutBlogBodyMedia(data, "uk");
  }

  // Reject empty case body saves that would wipe content / catalogs.
  if (id.startsWith("cases/body/")) {
    const slug = id.slice("cases/body/".length);
    const asRecord = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
    const hasLocale =
      (asRecord.uk && typeof asRecord.uk === "object") ||
      (asRecord.en && typeof asRecord.en === "object") ||
      (asRecord.ru && typeof asRecord.ru === "object");
    if (!hasLocale) {
      const recovered = buildCaseBodyDoc(slug);
      if (!recovered) {
        return adminJson({ ok: false, error: "empty_case_body" }, { status: 400 });
      }
      data = sanitizeCaseBodyBanners(
        applyBodyDocMediaEdits(recovered, {
          ...recovered,
          shared: {
            ...recovered.shared,
            ...((asRecord.shared && typeof asRecord.shared === "object"
              ? asRecord.shared
              : {}) as object),
          },
        }),
      );
    }
  }

  try {
    await writeCmsDoc(id, data, { bumpMedia: false });
  } catch (error) {
    const message = error instanceof Error ? error.message : "write_failed";
    if (message.startsWith("refusing_")) {
      return adminJson({ ok: false, error: message }, { status: 409 });
    }
    throw error;
  }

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

  const mediaVersion = shouldBumpMediaOnSave(id) ? bumpMediaVersion() : readMediaVersion();
  bustPublicCache();
  return adminJson({ ok: true, mediaVersion });
}

export async function POST(request: Request) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  let body: {
    action?: string;
    mode?: "fill-missing" | "force";
    type?: CreatePageType;
    slug?: string;
    titles?: Partial<Record<Locale, string>>;
  } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    // empty body ok for seed
  }

  if (body.action === "repair") {
    const { repairCmsStore } = await import("@/cms/repair");
    const result = await repairCmsStore();
    bustPublicCache();
    return adminJson({ ok: true, ...result });
  }

  if (!body.action || body.action === "seed") {
    const result = await seedCmsFromCode({
      mode: body.mode === "force" ? "force" : "fill-missing",
    });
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
