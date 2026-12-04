import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { resolveUploadDiskPath } from "@/lib/admin/media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".avif": "image/avif",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

type RouteContext = { params: Promise<{ path: string[] }> };

export async function GET(_request: Request, context: RouteContext) {
  const parts = (await context.params).path ?? [];
  const diskPath = resolveUploadDiskPath(parts);
  if (!diskPath) {
    return new Response("Not found", { status: 404 });
  }

  try {
    const info = await stat(diskPath);
    if (!info.isFile()) {
      return new Response("Not found", { status: 404 });
    }
    const data = await readFile(diskPath);
    const ext = path.extname(diskPath).toLowerCase();
    const type = MIME[ext] ?? "application/octet-stream";
    return new Response(data, {
      status: 200,
      headers: {
        "Content-Type": type,
        "Content-Length": String(data.byteLength),
        "Cache-Control": "public, max-age=60, must-revalidate",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
