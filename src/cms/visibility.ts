import { readCmsDoc, readCmsDocSync, writeCmsDoc } from "@/cms/store";

export type VisibilityKind = "cases" | "services" | "blog" | "pages";

export type VisibilityDoc = Partial<Record<VisibilityKind, string[]>>;

const DOC_ID = "visibility";

function asList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

export function readVisibilitySync(): VisibilityDoc {
  return readCmsDocSync<VisibilityDoc>(DOC_ID) ?? {};
}

export function hiddenSlugs(kind: VisibilityKind): string[] {
  return asList(readVisibilitySync()[kind]);
}

/** Missing doc or missing slug means the page is public. */
export function isContentVisible(kind: VisibilityKind, slug: string): boolean {
  return !hiddenSlugs(kind).includes(slug);
}

export async function setContentVisible(
  kind: VisibilityKind,
  slug: string,
  visible: boolean,
): Promise<VisibilityDoc> {
  const current = (await readCmsDoc<VisibilityDoc>(DOC_ID)) ?? {};
  const nextSet = new Set(asList(current[kind]));
  if (visible) nextSet.delete(slug);
  else nextSet.add(slug);
  const next: VisibilityDoc = {
    ...current,
    [kind]: [...nextSet],
  };
  await writeCmsDoc(DOC_ID, next, { bumpMedia: false });
  return next;
}
