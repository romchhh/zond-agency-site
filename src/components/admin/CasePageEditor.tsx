"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AdminMediaField } from "@/components/admin/AdminMediaField";
import {
  AdminEditorSection,
  AdminPageEditorShell,
  AdminTextField,
} from "@/components/admin/AdminPageEditorShell";
import { AdminMediaPicker } from "@/components/admin/AdminMediaPicker";
import { useSetMediaVersion } from "@/components/MediaVersionProvider";
import { localeMeta, locales, type Locale } from "@/i18n/config";
import type {
  CaseVisualBlock,
  CaseVisualGalleryLayout,
  CaseVisualImage,
} from "@/i18n/cases/types";
import {
  applyCaptionToBlocks,
  captionsFromBlocks,
  mediaMatchKey,
  normalizeCaptionEntry,
  stripBannerFromGalleryBlocks,
  stripBannerFromMediaList,
  type LocalizedCaption,
  type MediaCaptionsStore,
} from "@/lib/admin/media-captions";

type CaseBodyDoc = {
  shared?: {
    slug?: string;
    cover?: string;
    listCover?: string;
    media?: string[];
    theme?: { accent?: string };
    mediaCaptions?: MediaCaptionsStore;
  };
} & Partial<
  Record<
    Locale,
    {
      title?: string;
      description?: string;
      tagline?: string;
      serviceTag?: string;
      cardDescription?: string;
      body?: string;
      blocks?: CaseVisualBlock[];
    }
  >
>;

type Props = {
  value: unknown;
  onChange: (next: unknown) => void;
};

const EMPTY_MEDIA: string[] = [];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asDoc(value: unknown): CaseBodyDoc {
  return isPlainObject(value) ? (value as CaseBodyDoc) : { shared: {} };
}

async function uploadMany(
  files: FileList | File[] | null,
): Promise<{ urls: string[]; mediaVersion?: string }> {
  if (!files) return { urls: [] };
  let mediaVersion: string | undefined;
  const urls = (
    await Promise.all(
      Array.from(files).map(async (file) => {
        const form = new FormData();
        form.set("file", file);
        const response = await fetch("/api/admin/media", { method: "POST", body: form });
        const json = (await response.json()) as {
          item?: { url: string };
          mediaVersion?: string;
        };
        if (json.mediaVersion) mediaVersion = json.mediaVersion;
        return json.item?.url ?? "";
      }),
    )
  ).filter(Boolean);
  return { urls, mediaVersion };
}

function appendImagesToBlocks(
  blocks: CaseVisualBlock[] | undefined,
  urls: string[],
): CaseVisualBlock[] {
  const next = [...(blocks ?? [])];
  const pool = [...urls];
  while (pool.length) {
    const take = pool.length >= 2 ? 2 : 1;
    const images = pool.splice(0, take).map((src) => ({ src }));
    next.push({
      type: "gallery",
      layout: take === 2 ? "pair" : "wide",
      images,
    });
  }
  return next;
}

function galleryLayoutFor(
  images: CaseVisualImage[],
  prev?: CaseVisualBlock,
): CaseVisualGalleryLayout {
  if (images.length >= 3) {
    return prev?.type === "gallery" && prev.layout === "triple" ? "triple" : "pair";
  }
  if (images.length === 2) return "pair";
  return "wide";
}

/** Remove the N-th gallery image (flattened across blocks). */
function removeImageAt(
  blocks: CaseVisualBlock[] | undefined,
  mediaIndex: number,
): CaseVisualBlock[] | undefined {
  if (!blocks || mediaIndex < 0) return blocks;
  let cursor = 0;
  const next: CaseVisualBlock[] = [];
  for (const block of blocks) {
    if (block.type !== "gallery") {
      next.push(block);
      continue;
    }
    const images: CaseVisualImage[] = [];
    for (const image of block.images) {
      if (cursor === mediaIndex) {
        cursor += 1;
        continue;
      }
      cursor += 1;
      images.push(image);
    }
    if (!images.length) continue;
    next.push({ ...block, images, layout: galleryLayoutFor(images, block) });
  }
  return next;
}

/** Flattened gallery index of image `imageIndex` inside block `blockIndex`. */
function flatGalleryIndex(
  blocks: CaseVisualBlock[] | undefined,
  blockIndex: number,
  imageIndex: number,
): number {
  if (!blocks) return -1;
  let cursor = 0;
  for (let b = 0; b < blocks.length; b += 1) {
    const block = blocks[b];
    if (!block || block.type !== "gallery") continue;
    if (b === blockIndex) return cursor + imageIndex;
    cursor += block.images.length;
  }
  return -1;
}

export function CasePageEditor({ value, onChange }: Props) {
  const [locale, setLocale] = useState<Locale>("uk");
  const [pickerIndex, setPickerIndex] = useState<number | "add" | null>(null);
  const [galleryBusy, setGalleryBusy] = useState(false);
  const [galleryDrop, setGalleryDrop] = useState(false);
  const [galleryNote, setGalleryNote] = useState<string | null>(null);
  const galleryUploadRef = useRef<HTMLInputElement>(null);
  const setMediaVersion = useSetMediaVersion();
  const doc = asDoc(value);
  const shared = doc.shared ?? {};
  const localeData = doc[locale] ?? {};
  const rawMedia = Array.isArray(shared.media) ? shared.media : EMPTY_MEDIA;
  // Never show or edit cover/listCover inside the gallery strip.
  const media = useMemo(
    () => stripBannerFromMediaList(rawMedia, shared.cover, shared.listCover),
    [rawMedia, shared.cover, shared.listCover],
  );
  const storedCaptions = isPlainObject(shared.mediaCaptions)
    ? (shared.mediaCaptions as MediaCaptionsStore)
    : {};

  // Persist banner strip only — do NOT rewrite all gallery slots from media here
  // (that was pulling listCover/cover back in as gallery[0] when media was dirty).
  useEffect(() => {
    const cover = shared.cover;
    const listCover = shared.listCover;
    const cleanedMedia = stripBannerFromMediaList(rawMedia, cover, listCover);
    let nextDoc: CaseBodyDoc | null = null;

    if (cleanedMedia !== rawMedia) {
      nextDoc = {
        ...doc,
        shared: { ...shared, media: cleanedMedia },
      };
    }

    for (const loc of locales) {
      const data = (nextDoc ?? doc)[loc];
      if (!data?.blocks) continue;
      const blocks = stripBannerFromGalleryBlocks(
        data.blocks,
        cover,
        listCover,
      ) as CaseVisualBlock[];
      if (blocks === data.blocks) continue;
      if (!nextDoc) nextDoc = { ...doc };
      nextDoc[loc] = { ...data, blocks };
    }

    if (nextDoc) onChange(nextDoc);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional narrow deps
  }, [doc, rawMedia, onChange, shared.cover, shared.listCover]);

  /** Captions live in gallery blocks per locale; mediaCaptions is optional overlay. */
  const captionMap = useMemo(() => {
    const merged: Record<string, LocalizedCaption> = {};
    for (const loc of locales) {
      const fromBlocks = captionsFromBlocks(doc[loc]?.blocks);
      for (const [key, text] of Object.entries(fromBlocks)) {
        merged[key] = { ...merged[key], [loc]: text };
      }
    }
    for (const [key, value] of Object.entries(storedCaptions)) {
      const entry = normalizeCaptionEntry(value, locale);
      const match = mediaMatchKey(key);
      merged[key] = { ...merged[key], ...entry };
      merged[match] = { ...merged[match], ...entry };
    }
    return merged;
  }, [doc, storedCaptions, locale]);

  function captionFor(src: string, loc: Locale): string {
    const key = mediaMatchKey(src);
    return captionMap[src]?.[loc] ?? captionMap[key]?.[loc] ?? "";
  }

  function patchShared(patch: Partial<NonNullable<CaseBodyDoc["shared"]>>) {
    const nextShared = { ...shared, ...patch };
    const nextMedia = stripBannerFromMediaList(
      Array.isArray(nextShared.media) ? nextShared.media : media,
      nextShared.cover,
      nextShared.listCover,
    );
    const nextDoc: CaseBodyDoc = {
      ...doc,
      shared: { ...nextShared, media: nextMedia },
    };
    for (const loc of locales) {
      const data = doc[loc];
      if (!data?.blocks) continue;
      nextDoc[loc] = {
        ...data,
        blocks: stripBannerFromGalleryBlocks(
          data.blocks,
          nextShared.cover,
          nextShared.listCover,
        ) as CaseVisualBlock[],
      };
    }
    onChange(nextDoc);
  }

  function patchLocale(patch: Record<string, unknown>) {
    onChange({
      ...doc,
      [locale]: { ...localeData, ...patch },
    });
  }

  function replaceMediaAt(index: number, url: string) {
    const prev = media[index];
    // Refuse to park the page/card banner inside the gallery list.
    if (
      (shared.cover && mediaMatchKey(url) === mediaMatchKey(shared.cover)) ||
      (shared.listCover && mediaMatchKey(url) === mediaMatchKey(shared.listCover))
    ) {
      return;
    }
    const nextMedia = [...media];
    nextMedia[index] = url;
    let nextCaptions = { ...storedCaptions };
    if (prev && mediaMatchKey(prev) !== mediaMatchKey(url)) {
      const entry: LocalizedCaption = {
        ...captionMap[mediaMatchKey(prev)],
        ...normalizeCaptionEntry(
          storedCaptions[prev] ?? storedCaptions[mediaMatchKey(prev)],
          locale,
        ),
      };
      delete nextCaptions[prev];
      delete nextCaptions[mediaMatchKey(prev)];
      if (Object.keys(entry).length) nextCaptions[url] = entry;
      const nextDoc: CaseBodyDoc = {
        ...doc,
        shared: { ...shared, media: nextMedia, mediaCaptions: nextCaptions },
      };
      for (const loc of locales) {
        const data = doc[loc];
        if (!data?.blocks) continue;
        nextDoc[loc] = {
          ...data,
          // Slot-scoped: never rewrite every image that shares the old path.
          blocks: rewriteBlockSrcAt(data.blocks, index, prev, url),
        };
      }
      onChange(nextDoc);
      return;
    }
    patchShared({ media: nextMedia });
  }

  function setCaption(src: string, loc: Locale, text: string) {
    const key = mediaMatchKey(src);
    const prev: LocalizedCaption = {
      ...captionMap[key],
      ...normalizeCaptionEntry(storedCaptions[src] ?? storedCaptions[key], locale),
    };
    const nextEntry: LocalizedCaption = { ...prev };
    if (text.trim()) nextEntry[loc] = text;
    else delete nextEntry[loc];
    const nextCaptions: MediaCaptionsStore = { ...storedCaptions, [src]: nextEntry };
    const patch: CaseBodyDoc = {
      ...doc,
      shared: { ...shared, mediaCaptions: nextCaptions },
    };
    const targetLocaleData = doc[loc] ?? {};
    patch[loc] = {
      ...targetLocaleData,
      blocks: applyCaptionToBlocks(targetLocaleData.blocks, src, text) as CaseVisualBlock[],
    };
    onChange(patch);
  }

  function addMedia(urls: string[]) {
    const unique = stripBannerFromMediaList(
      urls.filter(Boolean),
      shared.cover,
      shared.listCover,
    ).filter((url) => !media.some((item) => mediaMatchKey(item) === mediaMatchKey(url)));
    if (!unique.length) return;
    const nextDoc: CaseBodyDoc = {
      ...doc,
      shared: { ...shared, media: [...media, ...unique] },
    };
    for (const loc of locales) {
      const data = doc[loc] ?? {};
      nextDoc[loc] = {
        ...data,
        blocks: appendImagesToBlocks(data.blocks, unique),
      };
    }
    onChange(nextDoc);
  }

  function removeMediaAt(index: number) {
    const src = media[index];
    if (!src) return;
    const nextMedia = media.filter((_, i) => i !== index);
    const nextCaptions = { ...storedCaptions };
    delete nextCaptions[src];
    delete nextCaptions[mediaMatchKey(src)];
    const nextDoc: CaseBodyDoc = {
      ...doc,
      shared: { ...shared, media: nextMedia, mediaCaptions: nextCaptions },
    };
    for (const loc of locales) {
      const data = doc[loc];
      if (!data) continue;
      nextDoc[loc] = {
        ...data,
        // Drop the same flattened gallery slot, not every path match.
        blocks: removeImageAt(data.blocks, index),
      };
    }
    onChange(nextDoc);
  }

  async function uploadGalleryFiles(files: FileList | File[] | null) {
    if (!files || files.length === 0) return;
    setGalleryBusy(true);
    setGalleryNote(null);
    try {
      const { urls, mediaVersion } = await uploadMany(files);
      if (mediaVersion) setMediaVersion(mediaVersion);
      if (!urls.length) {
        setGalleryNote("Файл не збережено. Спробуйте ще раз.");
        return;
      }
      if (urls.length < files.length) {
        setGalleryNote(`Додано ${urls.length} з ${files.length}. Решту не вдалося зберегти.`);
      }
      addMedia(urls);
    } finally {
      setGalleryBusy(false);
      if (galleryUploadRef.current) galleryUploadRef.current.value = "";
    }
  }

  const galleryImages = useMemo(() => {
    const fromBlocks: CaseVisualImage[] = [];
    for (const block of localeData.blocks ?? []) {
      if (block.type === "gallery") fromBlocks.push(...block.images);
    }
    return fromBlocks;
  }, [localeData.blocks]);

  return (
    <AdminPageEditorShell locale={locale} onLocaleChange={setLocale}>
      <AdminEditorSection
        title="Обкладинки"
        description="Спільні для всіх мов. Картка — listCover (фото/відео). Банер сторінки кейсу — cover (теж може бути відео)."
      >
        <div className="admin-case-covers">
          <AdminMediaField
            label="Картка (listCover)"
            value={shared.listCover ?? ""}
            onChange={(listCover) => {
              const nextMedia = stripBannerFromMediaList(media, shared.cover, listCover);
              const nextDoc: CaseBodyDoc = {
                ...doc,
                shared: { ...shared, listCover, media: nextMedia },
              };
              for (const loc of locales) {
                const data = doc[loc];
                if (!data?.blocks) continue;
                nextDoc[loc] = {
                  ...data,
                  blocks: stripBannerFromGalleryBlocks(
                    data.blocks,
                    shared.cover,
                    listCover,
                  ) as CaseVisualBlock[],
                };
              }
              onChange(nextDoc);
            }}
          />
          <AdminMediaField
            label="Банер сторінки (cover) — фото або відео"
            value={shared.cover ?? ""}
            onChange={(cover) => {
              const nextMedia = stripBannerFromMediaList(media, cover, shared.listCover);
              const nextDoc: CaseBodyDoc = {
                ...doc,
                shared: { ...shared, cover, media: nextMedia },
              };
              for (const loc of locales) {
                const data = doc[loc];
                if (!data?.blocks) continue;
                nextDoc[loc] = {
                  ...data,
                  blocks: stripBannerFromGalleryBlocks(
                    data.blocks,
                    cover,
                    shared.listCover,
                  ) as CaseVisualBlock[],
                };
              }
              onChange(nextDoc);
            }}
          />
        </div>
        <AdminTextField
          label="Акцент теми"
          value={shared.theme?.accent ?? ""}
          onChange={(accent) =>
            patchShared({ theme: { ...(shared.theme ?? {}), accent } })
          }
        />
      </AdminEditorSection>

      <AdminEditorSection title="Тексти кейсу" description={`Мова: ${locale.toUpperCase()}`}>
        <AdminTextField
          label="Заголовок"
          value={localeData.title ?? ""}
          onChange={(title) => patchLocale({ title })}
        />
        <AdminTextField
          label="Слоган / tagline"
          value={localeData.tagline ?? ""}
          onChange={(tagline) => patchLocale({ tagline })}
          multiline
          rows={2}
        />
        <AdminTextField
          label="Опис"
          value={localeData.description ?? ""}
          onChange={(description) => patchLocale({ description })}
          multiline
        />
        <AdminTextField
          label="Тег послуги"
          value={localeData.serviceTag ?? ""}
          onChange={(serviceTag) => patchLocale({ serviceTag })}
        />
        <AdminTextField
          label="Короткий опис на картці"
          value={localeData.cardDescription ?? ""}
          onChange={(cardDescription) => patchLocale({ cardDescription })}
          multiline
          rows={2}
        />
      </AdminEditorSection>

      <AdminEditorSection
        title="Галерея"
        description={`Фото й відео спільні для всіх мов. Підпис зараз: ${localeMeta[locale].label}.`}
      >
        <div
          className={`admin-media-list-drop${galleryDrop ? " is-active" : ""}`}
          onDragEnter={(e) => {
            e.preventDefault();
            setGalleryDrop(true);
          }}
          onDragOver={(e) => e.preventDefault()}
          onDragLeave={() => setGalleryDrop(false)}
          onDrop={(e) => {
            e.preventDefault();
            setGalleryDrop(false);
            void uploadGalleryFiles(e.dataTransfer.files);
          }}
        >
          <strong>Додати фото або відео</strong>
          <p className="admin-muted" style={{ margin: "6px 0 12px" }}>
            Перетягніть файли сюди, або оберіть з бібліотеки / з комп’ютера (jpg, png, webp, mp4, webm).
            Фото й відео стискаються під час завантаження. Після додавання натисніть «Зберегти», інакше на сайті лишиться старе медіа.
          </p>
          <div className="admin-vis-media-actions" style={{ justifyContent: "center" }}>
            <button
              type="button"
              className="admin-btn"
              disabled={galleryBusy}
              onClick={() => setPickerIndex("add")}
            >
              Бібліотека
            </button>
            <button
              type="button"
              className="admin-btn admin-btn-secondary"
              disabled={galleryBusy}
              onClick={() => galleryUploadRef.current?.click()}
            >
              {galleryBusy ? "Upload…" : "Upload фото/відео"}
            </button>
          </div>
          <input
            ref={galleryUploadRef}
            type="file"
            accept="image/*,video/mp4,video/webm"
            multiple
            hidden
            onChange={(e) => void uploadGalleryFiles(e.target.files)}
          />
          {galleryNote ? <p className="admin-muted">{galleryNote}</p> : null}
        </div>

        {media.length === 0 ? (
          <p className="admin-muted">У галереї ще немає файлів.</p>
        ) : (
          <div className="admin-media-grid">
            {media.map((src, index) => (
              <div key={`media-slot-${index}`} className="admin-media-tile">
                <AdminMediaField
                  label={`${/\.(mp4|webm)($|\?|#)/i.test(src) ? "Відео" : "Фото"} ${index + 1}`}
                  value={src}
                  onChange={(next) => {
                    if (!next.trim()) {
                      removeMediaAt(index);
                      return;
                    }
                    replaceMediaAt(index, next);
                  }}
                />
                <AdminTextField
                  label={`Підпис (${localeMeta[locale].label})`}
                  value={captionFor(src, locale)}
                  onChange={(text) => setCaption(src, locale, text)}
                />
                <button
                  type="button"
                  className="admin-btn admin-btn-secondary"
                  onClick={() => removeMediaAt(index)}
                >
                  Видалити
                </button>
              </div>
            ))}
          </div>
        )}
      </AdminEditorSection>

      <AdminEditorSection
        title="Блоки сторінки"
        description={`Порядок як на сайті. Підписи галерей — ${localeMeta[locale].label}.`}
      >
        {(localeData.blocks ?? []).map((block, index) => (
          <CaseBlockCard
            key={`block-${index}`}
            block={block}
            index={index}
            onChange={(nextBlock) => {
              const prevBlock = (localeData.blocks ?? [])[index];
              const blocks = [...(localeData.blocks ?? [])];
              blocks[index] = nextBlock;

              // Keep shared.media + other locales in sync for the changed slot only.
              if (
                prevBlock?.type === "gallery" &&
                nextBlock.type === "gallery" &&
                prevBlock.images.length === nextBlock.images.length
              ) {
                const swaps: Array<{ flatIndex: number; from: string; to: string }> = [];
                for (let i = 0; i < nextBlock.images.length; i += 1) {
                  const from = prevBlock.images[i]?.src;
                  const to = nextBlock.images[i]?.src;
                  if (!from || !to || mediaMatchKey(from) === mediaMatchKey(to)) continue;
                  const flatIndex = flatGalleryIndex(localeData.blocks, index, i);
                  if (flatIndex < 0) continue;
                  swaps.push({ flatIndex, from, to });
                }
                if (swaps.length) {
                  const nextMedia = [...media];
                  for (const { flatIndex, to } of swaps) {
                    if (flatIndex < nextMedia.length) nextMedia[flatIndex] = to;
                  }
                  const nextDoc: CaseBodyDoc = {
                    ...doc,
                    shared: { ...shared, media: nextMedia },
                    [locale]: { ...localeData, blocks },
                  };
                  for (const loc of locales) {
                    if (loc === locale) continue;
                    const other = doc[loc];
                    if (!other?.blocks) continue;
                    let otherBlocks: CaseVisualBlock[] = other.blocks;
                    for (const { flatIndex, from, to } of swaps) {
                      otherBlocks = rewriteBlockSrcAt(otherBlocks, flatIndex, from, to) ?? otherBlocks;
                    }
                    nextDoc[loc] = { ...other, blocks: otherBlocks };
                  }
                  onChange(nextDoc);
                  return;
                }
              }
              patchLocale({ blocks });
            }}
            onRemove={() => {
              patchLocale({
                blocks: (localeData.blocks ?? []).filter((_, i) => i !== index),
              });
            }}
            onMove={(dir) => {
              const blocks = [...(localeData.blocks ?? [])];
              const target = index + dir;
              if (target < 0 || target >= blocks.length) return;
              const tmp = blocks[target]!;
              blocks[target] = blocks[index]!;
              blocks[index] = tmp;
              patchLocale({ blocks });
            }}
          />
        ))}
        {galleryImages.length === 0 && !(localeData.blocks ?? []).length ? (
          <p className="admin-muted">Блоків ще немає — контент береться з body/markdown.</p>
        ) : null}
        <AdminTextField
          label="Body (markdown / теги медіа)"
          value={localeData.body ?? ""}
          onChange={(body) => patchLocale({ body })}
          multiline
          rows={8}
        />
      </AdminEditorSection>

      <AdminMediaPicker
        open={pickerIndex !== null}
        title="Додати фото або відео"
        onClose={() => setPickerIndex(null)}
        onSelect={(url) => {
          if (pickerIndex === "add") addMedia([url]);
          setPickerIndex(null);
        }}
      />
    </AdminPageEditorShell>
  );
}

/** Update only the N-th gallery image (flattened across blocks). */
function rewriteBlockSrcAt(
  blocks: CaseVisualBlock[] | undefined,
  mediaIndex: number,
  from: string,
  to: string,
): CaseVisualBlock[] | undefined {
  if (!blocks || mediaIndex < 0) return blocks;
  const fromKey = mediaMatchKey(from);
  let cursor = 0;
  const next: CaseVisualBlock[] = blocks.map((block) => {
    if (block.type !== "gallery") return block;
    return {
      ...block,
      images: block.images.map((image) => {
        const slot = cursor;
        cursor += 1;
        if (slot !== mediaIndex) return image;
        if (mediaMatchKey(image.src) !== fromKey) return image;
        return { ...image, src: to };
      }),
    };
  });
  return next;
}

function CaseBlockCard({
  block,
  index,
  onChange,
  onRemove,
  onMove,
}: {
  block: CaseVisualBlock;
  index: number;
  onChange: (next: CaseVisualBlock) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
}) {
  return (
    <div className="admin-editor-block-card">
      <div className="admin-editor-block-card-head">
        <strong>
          {index + 1}. {block.type}
        </strong>
        <div className="admin-vis-card-actions">
          <button type="button" className="admin-icon-btn" onClick={() => onMove(-1)}>
            ↑
          </button>
          <button type="button" className="admin-icon-btn" onClick={() => onMove(1)}>
            ↓
          </button>
          <button type="button" className="admin-icon-btn danger" onClick={onRemove}>
            ✕
          </button>
        </div>
      </div>
      {block.type === "section" ? (
        <>
          <AdminTextField
            label="Kicker"
            value={block.kicker}
            onChange={(kicker) => onChange({ ...block, kicker })}
          />
          <AdminTextField
            label="Заголовок блоку"
            value={block.title}
            onChange={(title) => onChange({ ...block, title })}
          />
          <AdminTextField
            label="Текст (рядки через Enter)"
            value={block.paragraphs.join("\n")}
            onChange={(text) =>
              onChange({
                ...block,
                paragraphs: text.split("\n").map((line) => line.trimEnd()),
              })
            }
            multiline
            rows={4}
          />
        </>
      ) : null}
      {block.type === "gallery" ? (
        <div className="admin-media-grid">
          {block.images.map((image, imageIndex) => {
            const kind = /\.(mp4|webm)($|\?|#)/i.test(image.src) ? "Відео" : "Фото";
            return (
              <div key={`gallery-image-${imageIndex}`}>
                <AdminMediaField
                  label={`${kind} ${imageIndex + 1}`}
                  value={image.src}
                  onChange={(src) => {
                    const images = block.images.map((item) => ({ ...item }));
                    if (!src.trim()) {
                      onChange({
                        ...block,
                        images: images.filter((_, i) => i !== imageIndex),
                      });
                      return;
                    }
                    images[imageIndex] = { ...images[imageIndex]!, src };
                    onChange({ ...block, images });
                  }}
                />
                <AdminTextField
                  label="Підпис"
                  value={image.caption ?? ""}
                  onChange={(caption) => {
                    const images = block.images.map((item) => ({ ...item }));
                    images[imageIndex] = { ...images[imageIndex]!, caption };
                    onChange({ ...block, images });
                  }}
                />
              </div>
            );
          })}
        </div>
      ) : null}
      {block.type === "quote" ? (
        <>
          <AdminTextField
            label="Цитата"
            value={block.paragraphs.join("\n")}
            onChange={(text) =>
              onChange({ ...block, paragraphs: text.split("\n") })
            }
            multiline
          />
          <AdminTextField
            label="Автор"
            value={block.author}
            onChange={(author) => onChange({ ...block, author })}
          />
        </>
      ) : null}
      {block.type === "facts" ||
      block.type === "deliverables" ||
      block.type === "manifesto" ||
      block.type === "palette" ||
      block.type === "banner" ||
      block.type === "collectionStats" ? (
        <p className="admin-muted">
          Тип «{block.type}» — редагуйте ключові тексти через поля вище або збережіть структуру з
          сайту. Галереї та секції покривають основний контент.
        </p>
      ) : null}
    </div>
  );
}
