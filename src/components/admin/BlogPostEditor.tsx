"use client";

import { useState } from "react";
import { AdminMediaField } from "@/components/admin/AdminMediaField";
import {
  AdminEditorSection,
  AdminPageEditorShell,
  AdminTextField,
} from "@/components/admin/AdminPageEditorShell";
import type { Locale } from "@/i18n/config";
import { fanOutBlogBodyMedia } from "@/lib/admin/sync-shared-media";

type BlogLocale = {
  slug?: string;
  title?: string;
  description?: string;
  cover?: string;
  published?: string;
  body?: string;
};

type Props = {
  value: unknown;
  onChange: (next: unknown) => void;
  slugHint?: string;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function BlogPostEditor({ value, onChange, slugHint }: Props) {
  const [locale, setLocale] = useState<Locale>("uk");
  const doc = isPlainObject(value) ? value : {};
  const copy = (isPlainObject(doc[locale]) ? doc[locale] : {}) as BlogLocale;

  function patchLocale(patch: Partial<BlogLocale>, mediaChanged = false) {
    const nextLocale = { ...copy, ...patch };
    if (!nextLocale.slug && slugHint) nextLocale.slug = slugHint;
    const nextDoc = { ...doc, [locale]: nextLocale };
    onChange(mediaChanged ? fanOutBlogBodyMedia(nextDoc, locale) : nextDoc);
  }

  return (
    <AdminPageEditorShell locale={locale} onLocaleChange={setLocale}>
      <AdminEditorSection title="Обкладинка" description="Спільна для всіх мов">
        <AdminMediaField
          label="Cover"
          value={copy.cover ?? ""}
          onChange={(cover) => patchLocale({ cover }, true)}
        />
      </AdminEditorSection>

      <AdminEditorSection title="Текст статті">
        <AdminTextField
          label="Slug"
          value={copy.slug ?? slugHint ?? ""}
          onChange={(slug) => patchLocale({ slug })}
        />
        <AdminTextField
          label="Заголовок"
          value={copy.title ?? ""}
          onChange={(title) => patchLocale({ title })}
        />
        <AdminTextField
          label="Опис"
          value={copy.description ?? ""}
          onChange={(description) => patchLocale({ description })}
          multiline
        />
        <AdminTextField
          label="Дата публікації"
          value={copy.published ?? ""}
          onChange={(published) => patchLocale({ published })}
        />
        <AdminTextField
          label="Текст (markdown, [IMG: path], [VID: path])"
          value={copy.body ?? ""}
          onChange={(body) => patchLocale({ body })}
          multiline
          rows={16}
        />
      </AdminEditorSection>
    </AdminPageEditorShell>
  );
}
