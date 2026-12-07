import { mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { optimizeUploadedBytes } from "@/lib/admin/optimize-upload";

/** Persistent uploads (survives deploy; served via /uploads/cms route). */
export const UPLOAD_DIR = path.join(process.cwd(), "data", "uploads", "cms");
/** Legacy location from earlier builds — still listed & served. */
export const LEGACY_UPLOAD_DIR = path.join(process.cwd(), "public", "uploads", "cms");
const ASSETS_DIR = path.join(process.cwd(), "public", "assets");

export type MediaItem = {
  url: string;
  name: string;
  source: "upload" | "assets";
};

export type SavedMedia = MediaItem & {
  bytesIn: number;
  bytesOut: number;
};

async function walkFiles(
  dir: string,
  baseUrl: string,
  source: MediaItem["source"],
  out: MediaItem[],
  depth = 0,
) {
  if (depth > 6) return;
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walkFiles(full, `${baseUrl}/${entry.name}`, source, out, depth + 1);
      continue;
    }
    if (!/\.(png|jpe?g|webp|gif|svg|mp4|webm|avif)$/i.test(entry.name)) continue;
    out.push({
      url: `${baseUrl}/${entry.name}`,
      name: entry.name,
      source,
    });
  }
}

export async function listMedia(limit = 5000): Promise<MediaItem[]> {
  const items: MediaItem[] = [];
  const seen = new Set<string>();
  for (const dir of [UPLOAD_DIR, LEGACY_UPLOAD_DIR]) {
    const batch: MediaItem[] = [];
    await walkFiles(dir, "/uploads/cms", "upload", batch);
    for (const item of batch) {
      if (seen.has(item.url)) continue;
      seen.add(item.url);
      items.push(item);
    }
  }
  await walkFiles(ASSETS_DIR, "/assets", "assets", items);
  items.sort((a, b) => {
    if (a.source !== b.source) return a.source === "upload" ? -1 : 1;
    return b.url.localeCompare(a.url);
  });
  return items.slice(0, limit);
}

export async function saveUploadedMedia(file: File): Promise<SavedMedia> {
  await mkdir(UPLOAD_DIR, { recursive: true });
  const ext = path.extname(file.name || "").toLowerCase() || ".bin";
  const safeExt = /\.(png|jpe?g|webp|gif|svg|mp4|webm|avif)$/i.test(ext) ? ext : ".bin";
  const raw = Buffer.from(await file.arrayBuffer());
  const optimized = await optimizeUploadedBytes(raw, safeExt);
  const name = `${Date.now()}-${randomBytes(4).toString("hex")}${optimized.ext}`;
  await writeFile(path.join(UPLOAD_DIR, name), optimized.data);
  return {
    url: `/uploads/cms/${name}`,
    name,
    source: "upload",
    bytesIn: raw.byteLength,
    bytesOut: optimized.data.byteLength,
  };
}

export function resolveUploadDiskPath(relativeParts: string[]): string | null {
  if (!relativeParts.length) return null;
  if (relativeParts.some((part) => !part || part === "." || part === ".." || part.includes("\0"))) {
    return null;
  }
  for (const root of [UPLOAD_DIR, LEGACY_UPLOAD_DIR]) {
    const candidate = path.resolve(root, ...relativeParts);
    if (candidate === root || candidate.startsWith(`${root}${path.sep}`)) {
      return candidate;
    }
  }
  return null;
}
