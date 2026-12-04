import { open, stat } from "node:fs/promises";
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

function parseRange(header: string | null, size: number): { start: number; end: number } | null {
  if (!header || !header.startsWith("bytes=")) return null;
  const spec = header.slice("bytes=".length).split(",")[0]?.trim();
  if (!spec) return null;
  const [rawStart, rawEnd] = spec.split("-");
  let start = rawStart ? Number(rawStart) : NaN;
  let end = rawEnd ? Number(rawEnd) : NaN;
  if (Number.isNaN(start)) {
    // suffix bytes: "-500"
    if (Number.isNaN(end)) return null;
    start = Math.max(0, size - end);
    end = size - 1;
  } else {
    if (Number.isNaN(end) || end >= size) end = size - 1;
  }
  if (start < 0 || start >= size || end < start) return null;
  return { start, end };
}

export async function GET(request: Request, context: RouteContext) {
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

    const ext = path.extname(diskPath).toLowerCase();
    const type = MIME[ext] ?? "application/octet-stream";
    const size = info.size;
    const range = parseRange(request.headers.get("range"), size);
    const cacheControl = "public, max-age=60, must-revalidate";

    // Mobile Safari / Chrome need Range for video posters & progressive play.
    if (range) {
      const { start, end } = range;
      const chunkSize = end - start + 1;
      const handle = await open(diskPath, "r");
      try {
        const buffer = Buffer.alloc(chunkSize);
        await handle.read(buffer, 0, chunkSize, start);
        return new Response(buffer, {
          status: 206,
          headers: {
            "Content-Type": type,
            "Content-Length": String(chunkSize),
            "Content-Range": `bytes ${start}-${end}/${size}`,
            "Accept-Ranges": "bytes",
            "Cache-Control": cacheControl,
          },
        });
      } finally {
        await handle.close();
      }
    }

    const handle = await open(diskPath, "r");
    try {
      const buffer = Buffer.alloc(size);
      if (size > 0) await handle.read(buffer, 0, size, 0);
      return new Response(buffer, {
        status: 200,
        headers: {
          "Content-Type": type,
          "Content-Length": String(size),
          "Accept-Ranges": "bytes",
          "Cache-Control": cacheControl,
        },
      });
    } finally {
      await handle.close();
    }
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
