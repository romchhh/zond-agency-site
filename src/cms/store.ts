import { copyFile, mkdir, readdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { destructiveWriteReason } from "@/cms/integrity";

type CacheEntry = { mtimeMs: number; data: unknown };

const cache = new Map<string, CacheEntry>();
const MAX_BACKUPS_PER_DOC = 8;

/**
 * Always under process.cwd()/data/cms/… so Turbopack scopes the FS trace.
 * Optional CMS_STORE_DIR is a folder name under data/cms/, default "content".
 */
export function cmsRootDir(): string {
  const leaf =
    process.env.CMS_STORE_DIR?.trim().replace(/[^a-zA-Z0-9_-]/g, "") || "content";
  return path.join(process.cwd(), "data", "cms", leaf);
}

function backupsRoot(): string {
  return path.join(process.cwd(), "data", "cms", "backups");
}

function docPath(docId: string): string {
  const safe = docId.replace(/[^a-zA-Z0-9/_-]/g, "_").replace(/\.\./g, "");
  return path.join(cmsRootDir(), `${safe}.json`);
}

function backupDirFor(docId: string): string {
  const safe = docId.replace(/[^a-zA-Z0-9/_-]/g, "_").replace(/\.\./g, "");
  return path.join(backupsRoot(), safe);
}

function mediaVersionPath(): string {
  return path.join(process.cwd(), "data", "cms", "media-version");
}

export function readMediaVersion(): string {
  try {
    return readFileSync(mediaVersionPath(), "utf8").trim() || "0";
  } catch {
    return "0";
  }
}

/** Bump public media cache token (`?v=`) so replaced assets refresh on the site. */
export function bumpMediaVersion(): string {
  const file = mediaVersionPath();
  const next = String(Date.now());
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, next);
  return next;
}

export function invalidateCmsCache(docId?: string): void {
  if (docId) cache.delete(docId);
  else cache.clear();
}

function readFresh<T>(docId: string, raw: string, mtimeMs: number): T {
  const data = JSON.parse(raw) as T;
  cache.set(docId, { mtimeMs, data });
  return data;
}

export function readCmsDocSync<T>(docId: string): T | null {
  const file = docPath(docId);
  if (!existsSync(file)) return null;
  try {
    const mtimeMs = statSync(file).mtimeMs;
    const hit = cache.get(docId);
    if (hit && hit.mtimeMs === mtimeMs) return hit.data as T;
    return readFresh<T>(docId, readFileSync(file, "utf8"), mtimeMs);
  } catch {
    return null;
  }
}

export async function readCmsDoc<T>(docId: string): Promise<T | null> {
  const file = docPath(docId);
  try {
    const mtimeMs = statSync(file).mtimeMs;
    const hit = cache.get(docId);
    if (hit && hit.mtimeMs === mtimeMs) return hit.data as T;
    return readFresh<T>(docId, await readFile(file, "utf8"), mtimeMs);
  } catch {
    return null;
  }
}

async function rotateBackups(dir: string): Promise<void> {
  let entries;
  try {
    entries = await readdir(dir);
  } catch {
    return;
  }
  const files = entries.filter((name) => name.endsWith(".json")).sort().reverse();
  for (const stale of files.slice(MAX_BACKUPS_PER_DOC)) {
    try {
      await unlink(path.join(dir, stale));
    } catch {
      // ignore
    }
  }
}

async function backupExistingDoc(docId: string, file: string): Promise<void> {
  if (!existsSync(file)) return;
  const dir = backupDirFor(docId);
  await mkdir(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const target = path.join(dir, `${stamp}.json`);
  try {
    await copyFile(file, target);
    await rotateBackups(dir);
  } catch (error) {
    console.error("cms: backup failed", docId, error);
  }
}

export type WriteCmsOptions = {
  bumpMedia?: boolean;
  /** Skip destructive-write guard (only for explicit force seed). */
  allowDestructive?: boolean;
  skipBackup?: boolean;
};

export async function writeCmsDoc(
  docId: string,
  data: unknown,
  options?: WriteCmsOptions,
): Promise<void> {
  const previous = await readCmsDoc(docId);
  if (!options?.allowDestructive) {
    const reason = destructiveWriteReason(docId, previous, data);
    if (reason) {
      throw new Error(reason);
    }
  }

  const file = docPath(docId);
  await mkdir(path.dirname(file), { recursive: true });
  if (!options?.skipBackup) {
    await backupExistingDoc(docId, file);
  }

  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  await rename(tmp, file);
  cache.set(docId, { mtimeMs: statSync(file).mtimeMs, data });
  // Catalog/text saves must not bust every image on the site (causes cover flicker).
  if (options?.bumpMedia) bumpMediaVersion();
}

export async function listCmsDocIds(): Promise<string[]> {
  const root = cmsRootDir();
  if (!existsSync(root)) return [];

  const ids: string[] = [];

  async function walk(dir: string, prefix: string) {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const next = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(next, prefix ? `${prefix}/${entry.name}` : entry.name);
      } else if (entry.isFile() && entry.name.endsWith(".json")) {
        const base = entry.name.replace(/\.json$/, "");
        ids.push(prefix ? `${prefix}/${base}` : base);
      }
    }
  }

  await walk(root, "");
  return ids.sort();
}

export function cmsDocExists(docId: string): boolean {
  return existsSync(docPath(docId));
}

export function listCmsDocIdsSync(): string[] {
  const root = cmsRootDir();
  if (!existsSync(root)) return [];
  const ids: string[] = [];

  function walk(dir: string, prefix: string) {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const next = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(next, prefix ? `${prefix}/${entry.name}` : entry.name);
      } else if (entry.isFile() && entry.name.endsWith(".json")) {
        const base = entry.name.replace(/\.json$/, "");
        ids.push(prefix ? `${prefix}/${base}` : base);
      }
    }
  }

  walk(root, "");
  return ids.sort();
}
