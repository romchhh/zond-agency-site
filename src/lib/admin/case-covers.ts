import { buildCaseBodyDoc } from "@/cms/seed";
import { readCmsDoc, writeCmsDoc } from "@/cms/store";
import { syncCaseBodyIntoCatalogs } from "@/cms/sync-case-catalogs";
import { getCases } from "@/i18n/cases";
import { applyBodyDocMediaEdits } from "@/lib/admin/media-captions";

export type CaseCoverRow = {
  slug: string;
  title: string;
  cover: string;
  listCover: string;
  cardSrc: string;
};

type CaseBodyDoc = {
  shared?: {
    slug?: string;
    cover?: string;
    listCover?: string;
    media?: string[];
    theme?: unknown;
  };
  uk?: { title?: string };
  en?: { title?: string };
  ru?: { title?: string };
  [key: string]: unknown;
};

function isUsableBody(body: CaseBodyDoc | null | undefined): body is CaseBodyDoc {
  if (!body || typeof body !== "object") return false;
  const shared = body.shared;
  if (!shared || typeof shared !== "object") return false;
  const hasLocale =
    Boolean(body.uk && typeof body.uk === "object") ||
    Boolean(body.en && typeof body.en === "object") ||
    Boolean(body.ru && typeof body.ru === "object");
  return hasLocale;
}

async function loadCaseBody(slug: string): Promise<CaseBodyDoc> {
  const existing = await readCmsDoc<CaseBodyDoc>(`cases/body/${slug}`);
  if (isUsableBody(existing)) return existing;
  const fromCode = buildCaseBodyDoc(slug);
  if (fromCode) return fromCode as CaseBodyDoc;
  return {
    shared: { slug, cover: "", listCover: "", media: [], theme: { accent: "#ff7100" } },
    uk: { title: slug },
  };
}

export async function listCaseCoverRows(): Promise<CaseCoverRow[]> {
  const cases = getCases("uk");
  return cases.map((item) => ({
    slug: item.slug,
    title: item.title,
    cover: item.cover || "",
    listCover: item.listCover || "",
    cardSrc: item.listCover || item.cover || "",
  }));
}

export async function updateCaseCovers(
  slug: string,
  input: { cover?: string; listCover?: string },
): Promise<CaseCoverRow> {
  const docId = `cases/body/${slug}`;
  const body = await loadCaseBody(slug);
  const prevShared = body.shared ?? { slug, cover: "", listCover: "", media: [] };
  const shared = {
    ...prevShared,
    slug,
    cover: typeof prevShared.cover === "string" ? prevShared.cover : "",
    listCover: typeof prevShared.listCover === "string" ? prevShared.listCover : "",
    media: Array.isArray(prevShared.media) ? prevShared.media : [],
    theme: prevShared.theme ?? { accent: "#ff7100" },
  };

  if (typeof input.cover === "string") shared.cover = input.cover.trim();
  if (typeof input.listCover === "string") shared.listCover = input.listCover.trim();

  const next = applyBodyDocMediaEdits(body, { ...body, shared }) as CaseBodyDoc;
  await writeCmsDoc(docId, next, { bumpMedia: true });
  await syncCaseBodyIntoCatalogs(slug, next as never);

  const title =
    (body.uk && typeof body.uk === "object" && "title" in body.uk
      ? String(body.uk.title ?? "")
      : "") ||
    (body.en && typeof body.en === "object" && "title" in body.en
      ? String(body.en.title ?? "")
      : "") ||
    slug;

  return {
    slug,
    title,
    cover: shared.cover,
    listCover: shared.listCover,
    cardSrc: shared.listCover || shared.cover || "",
  };
}
