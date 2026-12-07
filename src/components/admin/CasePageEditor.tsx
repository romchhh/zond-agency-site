"use client";

import { useMemo, useRef, useState } from "react";
import { AdminMediaField } from "@/components/admin/AdminMediaField";
import {
  AdminEditorSection,
  AdminPageEditorShell,
  AdminTextField,
} from "@/components/admin/AdminPageEditorShell";
import { AdminMediaPicker } from "@/components/admin/AdminMediaPicker";
import { useSetMediaVersion } from "@/components/MediaVersionProvider";
import { localeMeta, locales, type Locale } from "@/i18n/config";
import type { CaseVisualBlock, CaseVisualImage } from "@/i18n/cases/types";
import {
  applyCaptionToBlocks,
  captionsFromBlocks,
  mediaMatchKey,
  normalizeCaptionEntry,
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

function removeImageFromBlocks(
  blocks: CaseVisualBlock[] | undefined,
  src: string,
): CaseVisualBlock[] | undefined {
  if (!blocks) return blocks;
  const key = mediaMatchKey(src);
  const next: CaseVisualBlock[] = [];
  for (const block of blocks) {
    if (block.type !== "gallery") {
      next.push(block);
      continue;
    }
    const images = block.images.filter((image) => mediaMatchKey(image.src) !== key);
    if (images.length === block.images.length) {
      next.push(block);
      continue;
    }
    if (!images.length) continue;
    const layout =
      images.length >= 3
        ? block.layout === "triple"
          ? "triple"
          : "pair"
        : images.length === 2
          ? "pair"
          : "wide";
    next.push({ ...block, images, layout });
  }
  return next;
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
  const media = Array.isArray(shared.media) ? shared.media : [];
  const storedCaptions = isPlainObject(shared.mediaCaptions)
    ? (shared.mediaCaptions as MediaCaptionsStore)
    : {};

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
    onChange({
      ...doc,
      shared: { ...shared, ...patch },
    });
  }

  function patchLocale(patch: Record<string, unknown>) {
    onChange({
      ...doc,
      [locale]: { ...localeData, ...patch },
    });
  }

  function replaceMediaAt(index: number, url: string) {
    const prev = media[index];
    const nextMedia = [...media];
    nextMedia[index] = url;
    let nextCaptions = { ...storedCaptions };
    if (prev && prev !== url) {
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
          blocks: rewriteBlockSrc(data.blocks, prev, url),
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
    const unique = urls.filter(Boolean);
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
        blocks: removeImageFromBlocks(data.blocks, src),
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
            onChange={(listCover) => patchShared({ listCover })}
          />
          <AdminMediaField
            label="Банер сторінки (cover) — фото або відео"
            value={shared.cover ?? ""}
            onChange={(cover) => patchShared({ cover })}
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
              <div key={`${src}-${index}`} className="admin-media-tile">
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
            key={index}
            block={block}
            index={index}
            onChange={(nextBlock) => {
              const blocks = [...(localeData.blocks ?? [])];
              blocks[index] = nextBlock;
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

function rewriteBlockSrc(
  blocks: CaseVisualBlock[] | undefined,
  from: string,
  to: string,
): CaseVisualBlock[] | undefined {
  if (!blocks) return blocks;
  const fromKey = mediaMatchKey(from);
  return blocks.map((block) => {
    if (block.type !== "gallery") return block;
    return {
      ...block,
      images: block.images.map((image) =>
        mediaMatchKey(image.src) === fromKey ? { ...image, src: to } : image,
      ),
    };
  });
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
              <div key={`${image.src}-${imageIndex}`}>
                <AdminMediaField
                  label={`${kind} ${imageIndex + 1}`}
                  value={image.src}
                  onChange={(src) => {
                    const images = [...block.images];
                    if (!src.trim()) {
                      onChange({
                        ...block,
                        images: images.filter((_, i) => i !== imageIndex),
                      });
                      return;
                    }
                    images[imageIndex] = { ...image, src };
                    onChange({ ...block, images });
                  }}
                />
                <AdminTextField
                  label="Підпис"
                  value={image.caption ?? ""}
                  onChange={(caption) => {
                    const images = [...block.images];
                    images[imageIndex] = { ...image, caption };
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
