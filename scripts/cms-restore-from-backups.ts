/**
 * Restore CMS case docs from local backups, preferring the snapshot that still
 * has the richest *diverse* /uploads/cms media (not duplicated junk, not repo assets).
 *
 * Usage: npx tsx scripts/cms-restore-from-backups.ts
 *        npx tsx scripts/cms-restore-from-backups.ts home-hub
 */
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { bumpMediaVersion, cmsRootDir } from "../src/cms/store";

const root = process.cwd();
const backupsRoot = path.join(root, "data", "cms", "backups");
const contentRoot = cmsRootDir();

async function listJson(dir: string): Promise<string[]> {
  if (!existsSync(dir)) return [];
  const entries = await readdir(dir);
  return entries.filter((name) => name.endsWith(".json")).sort();
}

function isE2EUpload(src: string): boolean {
  return /\/uploads\/cms\/E2E[-_]/i.test(src);
}

/** Higher is better: diverse real uploads beat duplicated or asset-only snapshots. */
function scoreBackup(text: string): { score: number; uploads: number; unique: number } {
  const all = text.match(/\/uploads\/cms\/[^"'\s]+/g) ?? [];
  const real = all.filter((src) => !isE2EUpload(src));
  const unique = new Set(real.map((src) => src.split("?")[0]!.toLowerCase())).size;
  const assets = (text.match(/\/assets\/cases\/[^"'\s]+/g) ?? []).length;
  // Prefer many unique uploads; penalize asset-only and near-total duplication.
  const diversity = real.length ? unique / real.length : 0;
  const score = unique * 10_000 + Math.round(diversity * 1_000) + real.length - Math.floor(assets / 10);
  return { score, uploads: real.length, unique };
}

async function pickBackup(dir: string): Promise<{ file: string; meta: ReturnType<typeof scoreBackup> } | null> {
  const files = await listJson(dir);
  if (!files.length) return null;
  let best: { file: string; meta: ReturnType<typeof scoreBackup>; name: string } | null = null;
  for (const name of files) {
    const full = path.join(dir, name);
    const text = await readFile(full, "utf8");
    const meta = scoreBackup(text);
    if (
      !best ||
      meta.score > best.meta.score ||
      (meta.score === best.meta.score && name > best.name)
    ) {
      best = { file: full, meta, name };
    }
  }
  return best ? { file: best.file, meta: best.meta } : null;
}

async function restoreDoc(backupRelDir: string, contentRelFile: string): Promise<boolean> {
  const backupDir = path.join(backupsRoot, backupRelDir);
  const picked = await pickBackup(backupDir);
  if (!picked) {
    console.log(`skip (no backup): ${backupRelDir}`);
    return false;
  }
  // Don't overwrite a content file that already has more unique real uploads
  // than the best backup (unless backup is clearly richer).
  const dest = path.join(contentRoot, contentRelFile);
  if (existsSync(dest)) {
    const currentText = await readFile(dest, "utf8");
    const current = scoreBackup(currentText);
    if (current.unique > picked.meta.unique) {
      console.log(
        `skip (content richer): ${contentRelFile} contentUnique=${current.unique} backupUnique=${picked.meta.unique}`,
      );
      return false;
    }
    if (current.unique === picked.meta.unique && current.uploads >= picked.meta.uploads) {
      console.log(`skip (same richness): ${contentRelFile}`);
      return false;
    }
  }
  await mkdir(path.dirname(dest), { recursive: true });
  const text = await readFile(picked.file, "utf8");
  await writeFile(dest, text.endsWith("\n") ? text : `${text}\n`, "utf8");
  console.log(
    `restored ${contentRelFile} <- ${path.relative(root, picked.file)} uniqueUploads=${picked.meta.unique} uploads=${picked.meta.uploads}`,
  );
  return true;
}

async function main() {
  if (!existsSync(backupsRoot)) {
    console.error("No data/cms/backups — nothing to restore.");
    process.exit(1);
  }

  const only = process.argv.slice(2).filter((arg) => !arg.startsWith("-"));

  let count = 0;
  if (!only.length) {
    for (const locale of ["en", "uk", "ru"]) {
      if (await restoreDoc(`cases/catalog/${locale}`, `cases/catalog/${locale}.json`)) count += 1;
    }
    if (await restoreDoc("cases/published", "cases/published.json")) count += 1;
  }

  const restoredBodies: string[] = [];
  const bodyBackup = path.join(backupsRoot, "cases", "body");
  if (existsSync(bodyBackup)) {
    const slugs = await readdir(bodyBackup);
    for (const slug of slugs.sort()) {
      if (only.length && !only.includes(slug)) continue;
      const dir = path.join(bodyBackup, slug);
      try {
        const files = await listJson(dir);
        if (!files.length) continue;
      } catch {
        continue;
      }
      if (await restoreDoc(`cases/body/${slug}`, `cases/body/${slug}.json`)) {
        count += 1;
        restoredBodies.push(slug);
      }
    }
  }

  if (restoredBodies.length) {
    const { syncCaseBodyIntoCatalogs } = await import("../src/cms/sync-case-catalogs");
    for (const slug of restoredBodies) {
      const file = path.join(contentRoot, "cases", "body", `${slug}.json`);
      const body = JSON.parse(await readFile(file, "utf8")) as never;
      await syncCaseBodyIntoCatalogs(slug, body);
      console.log(`synced catalogs <- body/${slug}`);
    }
  }

  const mediaVersion = bumpMediaVersion();
  console.log(`Done. Restored ${count} docs. media-version=${mediaVersion}`);
  console.log("Upload files themselves live in data/uploads/cms (and legacy public/uploads/cms).");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
