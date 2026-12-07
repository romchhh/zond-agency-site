import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";

const IMAGE_MAX_EDGE = 2400;
const JPEG_QUALITY = 82;
const WEBP_QUALITY = 80;
const AVIF_QUALITY = 55;

/** Gallery/cover video: enough for a phone and a desktop card, not a master file. */
const VIDEO_MAX_EDGE = 1280;
const VIDEO_CRF = 30;
const VIDEO_TIMEOUT_MS = 90_000;

export type OptimizedUpload = {
  data: Buffer;
  ext: string;
};

function evenScaleFilter(maxEdge: number): string {
  return `scale='min(${maxEdge},iw)':'min(${maxEdge},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`;
}

function run(cmd: string, args: string[], timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`${cmd} timed out`));
    }, timeoutMs);
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > 4000) stderr = stderr.slice(-4000);
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(stderr.trim() || `${cmd} exited ${code}`));
    });
  });
}

async function optimizeImage(input: Buffer, ext: string): Promise<OptimizedUpload> {
  const image = sharp(input, { failOn: "none", animated: false });
  const meta = await image.metadata();
  if ((meta.pages ?? 1) > 1) return { data: input, ext };

  let pipeline = image.rotate();
  if ((meta.width ?? 0) > IMAGE_MAX_EDGE || (meta.height ?? 0) > IMAGE_MAX_EDGE) {
    pipeline = pipeline.resize({
      width: IMAGE_MAX_EDGE,
      height: IMAGE_MAX_EDGE,
      fit: "inside",
      withoutEnlargement: true,
    });
  }

  let outExt = ext;
  let output: Buffer;
  if (ext === ".webp") {
    output = await pipeline.webp({ quality: WEBP_QUALITY, effort: 4 }).toBuffer();
  } else if (ext === ".avif") {
    output = await pipeline.avif({ quality: AVIF_QUALITY, effort: 4 }).toBuffer();
  } else if (ext === ".png" && meta.hasAlpha) {
    output = await pipeline.png({ compressionLevel: 9 }).toBuffer();
  } else {
    output = await pipeline.jpeg({ quality: JPEG_QUALITY, mozjpeg: true }).toBuffer();
    outExt = ".jpg";
  }

  if (output.byteLength >= input.byteLength) return { data: input, ext };
  return { data: output, ext: outExt };
}

async function optimizeVideo(input: Buffer, ext: string): Promise<OptimizedUpload> {
  // Already light enough for a card/gallery loop.
  if (input.byteLength < 900 * 1024) return { data: input, ext };

  const dir = await mkdtemp(path.join(tmpdir(), "zond-media-"));
  const src = path.join(dir, `in${ext}`);
  const outExt = ext === ".webm" ? ".webm" : ".mp4";
  const dest = path.join(dir, `out${outExt}`);
  try {
    await writeFile(src, input);
    const scale = evenScaleFilter(VIDEO_MAX_EDGE);
    if (outExt === ".webm") {
      await run(
        "ffmpeg",
        [
          "-y",
          "-i",
          src,
          "-an",
          "-vf",
          scale,
          "-c:v",
          "libvpx-vp9",
          "-crf",
          String(VIDEO_CRF),
          "-b:v",
          "0",
          "-cpu-used",
          "6",
          "-row-mt",
          "1",
          "-deadline",
          "realtime",
          dest,
        ],
        VIDEO_TIMEOUT_MS,
      );
    } else {
      await run(
        "ffmpeg",
        [
          "-y",
          "-i",
          src,
          "-an",
          "-vf",
          scale,
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-crf",
          String(VIDEO_CRF),
          "-pix_fmt",
          "yuv420p",
          "-movflags",
          "+faststart",
          dest,
        ],
        VIDEO_TIMEOUT_MS,
      );
    }
    const output = await readFile(dest);
    if (output.byteLength === 0 || output.byteLength >= input.byteLength * 0.92) {
      return { data: input, ext };
    }
    return { data: output, ext: outExt };
  } catch (error) {
    console.error("cms: video optimize skipped", error instanceof Error ? error.message : error);
    return { data: input, ext };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Shrink photos and looping videos at upload time. Original is kept if the result is not smaller. */
export async function optimizeUploadedBytes(input: Buffer, ext: string): Promise<OptimizedUpload> {
  const lower = ext.toLowerCase();
  if (lower === ".svg" || lower === ".gif") return { data: input, ext: lower };
  if (lower === ".jpg" || lower === ".jpeg" || lower === ".png" || lower === ".webp" || lower === ".avif") {
    try {
      return await optimizeImage(input, lower === ".jpeg" ? ".jpg" : lower);
    } catch (error) {
      console.error("cms: image optimize skipped", error instanceof Error ? error.message : error);
      return { data: input, ext: lower };
    }
  }
  if (lower === ".mp4" || lower === ".webm") return optimizeVideo(input, lower);
  return { data: input, ext: lower };
}
