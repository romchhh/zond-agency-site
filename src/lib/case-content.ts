export type CaseHeroMedia = {
  kind: "img" | "vid";
  path: string;
  src: string;
};

const MEDIA_TAG_RE = /\[(IMG|VID):\s*(.+?)\]/g;
const COVER_RE = /01_cover/i;
const VIDEO_EXT_RE = /\.(mp4|webm)($|\?|#)/i;

export function caseMediaSrc(path: string): string {
  if (path.startsWith("/") || path.startsWith("http")) return path;
  return `/assets/cases/${path.replace(/^media\//, "")}`;
}

export function isCaseHeroVideoSrc(src: string): boolean {
  return VIDEO_EXT_RE.test(src);
}

function heroFromSrc(pathOrUrl: string): CaseHeroMedia {
  const src = caseMediaSrc(pathOrUrl.trim());
  return {
    kind: isCaseHeroVideoSrc(src) ? "vid" : "img",
    path: pathOrUrl.trim(),
    src,
  };
}

function isCoverMedia(path: string): boolean {
  return COVER_RE.test(path);
}

function isDetailHeroMedia(path: string): boolean {
  if (isCoverMedia(path)) return false;
  const filename = path.split("/").pop() ?? "";
  return /^02[_\-.]/i.test(filename);
}

function cleanCaseBody(body: string): string {
  return body
    .replace(/^(?:Uaru\s*\n)+/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function removeMediaTag(body: string, path: string): string {
  const tag = new RegExp(`\\[(?:IMG|VID):\\s*${path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\]\\s*`, "i");
  return cleanCaseBody(body.replace(tag, ""));
}

export function extractCaseHeroMedia(body: string): {
  hero: CaseHeroMedia | null;
  body: string;
} {
  const matches = [...body.matchAll(MEDIA_TAG_RE)];
  const heroMatch =
    matches.find((match) => isDetailHeroMedia(match[2])) ??
    matches.find((match) => !isCoverMedia(match[2]));

  if (!heroMatch) {
    return { hero: null, body: cleanCaseBody(body) };
  }

  const path = heroMatch[2];
  // Extension wins over tag — admin may store [IMG: …/cover.mp4].
  const taggedVid = heroMatch[1] === "VID" || isCaseHeroVideoSrc(path);
  const hero: CaseHeroMedia = {
    kind: taggedVid ? "vid" : "img",
    path,
    src: caseMediaSrc(path),
  };

  return {
    hero,
    body: removeMediaTag(body, path),
  };
}

type CaseCoverLike = {
  cover?: string;
  listCover?: string;
  media?: string[];
};

/**
 * Page banner (= admin "cover"): image or video.
 * Falls back to first suitable body media tag when cover is empty.
 */
export function resolveCasePageHero(
  caseItem: CaseCoverLike,
  body: string,
): { hero: CaseHeroMedia | null; body: string } {
  const cover = caseItem.cover?.trim();
  if (cover) {
    return {
      hero: heroFromSrc(cover),
      // Keep body media intact — cover is the dedicated page banner field.
      body: cleanCaseBody(body),
    };
  }
  return extractCaseHeroMedia(body);
}

/** Still frame under a video banner (listCover image, else first non-video media). */
export function resolveCaseHeroPoster(caseItem: CaseCoverLike, hero: CaseHeroMedia | null): string | undefined {
  if (!hero || hero.kind !== "vid") return undefined;

  const candidates = [
    caseItem.listCover,
    caseItem.cover,
    ...(caseItem.media ?? []).map((path) => caseMediaSrc(path)),
  ];

  for (const candidate of candidates) {
    const src = candidate?.trim();
    if (!src || isCaseHeroVideoSrc(src)) continue;
    // Don't use the video URL itself as poster.
    if (caseMediaSrc(src) === hero.src) continue;
    return caseMediaSrc(src);
  }
  return undefined;
}

export function isAnimatedCaseMedia(src: string): boolean {
  return src.endsWith(".gif");
}

export function ensureCaseBodyMedia(
  body: string,
  media: string[],
  options?: { skipMissingAppend?: boolean },
): string {
  if (options?.skipMissingAppend || !media.length) return body;

  const inBody = new Set(
    [...body.matchAll(MEDIA_TAG_RE)].map((match) => match[2]),
  );

  const missing = media.filter((path) => {
    if (isCoverMedia(path)) return false;
    return !inBody.has(path);
  });

  if (!missing.length) return body;

  const tags = missing.map((path) => `[IMG: ${path}]`).join("\n\n");
  return `${body}\n\n${tags}`.trim();
}
