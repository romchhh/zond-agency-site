/**
 * Restore CMS case docs from the oldest local backups (state before hard restore).
 * Prefers a backup that still references /uploads/cms when available.
 *
 * Usage: npx tsx scripts/cms-restore-from-backups.ts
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

function hasUploads(text: string): boolean {
  return text.includes("/uploads/cms/");
}

async function pickBackup(dir: string): Promise<string | null> {
  const files = await listJson(dir);
  if (!files.length) return null;
  let best: string | null = null;
  let bestUploads = -1;
  for (const name of files) {
    const full = path.join(dir, name);
    const text = await readFile(full, "utf8");
    const uploads = (text.match(/\/uploads\/cms\//g) ?? []).length;
    // Prefer the richest CMS-upload snapshot; tie-break to newer stamp.
    if (uploads > bestUploads || (uploads === bestUploads && (!best || name > path.basename(best)))) {
      best = full;
      bestUploads = uploads;
    }
  }
  return best;
}

async function restoreDoc(backupRelDir: string, contentRelFile: string): Promise<boolean> {
  const backupDir = path.join(backupsRoot, backupRelDir);
  const src = await pickBackup(backupDir);
  if (!src) {
    console.log(`skip (no backup): ${backupRelDir}`);
    return false;
  }
  const dest = path.join(contentRoot, contentRelFile);
  await mkdir(path.dirname(dest), { recursive: true });
  const text = await readFile(src, "utf8");
  await writeFile(dest, text.endsWith("\n") ? text : `${text}\n`, "utf8");
  console.log(
    `restored ${contentRelFile} <- ${path.relative(root, src)} uploads=${hasUploads(text)}`,
  );
  return true;
}

async function main() {
  if (!existsSync(backupsRoot)) {
    console.error("No data/cms/backups — nothing to restore.");
    process.exit(1);
  }

  let count = 0;
  for (const locale of ["en", "uk", "ru"]) {
    if (await restoreDoc(`cases/catalog/${locale}`, `cases/catalog/${locale}.json`)) count += 1;
  }
  if (await restoreDoc("cases/published", "cases/published.json")) count += 1;

  const bodyBackup = path.join(backupsRoot, "cases", "body");
  if (existsSync(bodyBackup)) {
    const slugs = await readdir(bodyBackup);
    for (const slug of slugs.sort()) {
      const dir = path.join(bodyBackup, slug);
      // skip files
      try {
        const files = await listJson(dir);
        if (!files.length) continue;
      } catch {
        continue;
      }
      if (await restoreDoc(`cases/body/${slug}`, `cases/body/${slug}.json`)) count += 1;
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
