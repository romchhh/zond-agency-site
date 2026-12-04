"use client";

import { useState } from "react";
import {
  AdminEditorSection,
  AdminPageEditorShell,
  AdminTextField,
} from "@/components/admin/AdminPageEditorShell";
import type { Locale } from "@/i18n/config";

type Props = {
  value: unknown;
  docId: string;
  localeMap?: boolean;
  onChange: (next: unknown) => void;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Compact forms for titles / meta / published lists — no JSON tree. */
export function SimpleSettingsEditor({ value, docId, localeMap, onChange }: Props) {
  const [locale, setLocale] = useState<Locale>("uk");

  if (docId === "cases/published" && Array.isArray(value)) {
    return (
      <AdminEditorSection
        title="Порядок кейсів"
        description="Один slug на рядок — так вони йдуть на /projects"
      >
        <AdminTextField
          label="Slug-и"
          value={(value as string[]).join("\n")}
          onChange={(text) =>
            onChange(
              text
                .split("\n")
                .map((line) => line.trim())
                .filter(Boolean),
            )
          }
          multiline
          rows={16}
        />
      </AdminEditorSection>
    );
  }

  if (localeMap && isPlainObject(value)) {
    const copy = isPlainObject(value[locale]) ? value[locale] : {};
    return (
      <AdminPageEditorShell locale={locale} onLocaleChange={setLocale} sharedNote="">
        <AdminEditorSection title="Налаштування">
          {Object.entries(copy).map(([key, child]) => {
            if (typeof child === "string") {
              return (
                <AdminTextField
                  key={key}
                  label={key}
                  value={child}
                  onChange={(next) =>
                    onChange({
                      ...value,
                      [locale]: { ...copy, [key]: next },
                    })
                  }
                  multiline={child.length > 80 || key.toLowerCase().includes("description")}
                />
              );
            }
            if (
              isPlainObject(child) &&
              Object.values(child).every((item) => typeof item === "string")
            ) {
              return (
                <div key={key} className="admin-editor-block-card">
                  <strong>{key}</strong>
                  {Object.entries(child).map(([subKey, subVal]) => (
                    <AdminTextField
                      key={subKey}
                      label={subKey}
                      value={asString(subVal)}
                      onChange={(next) =>
                        onChange({
                          ...value,
                          [locale]: {
                            ...copy,
                            [key]: { ...child, [subKey]: next },
                          },
                        })
                      }
                    />
                  ))}
                </div>
              );
            }
            return (
              <p key={key} className="admin-muted">
                Поле «{key}» має вкладену структуру — змініть через відповідну сторінку розділу.
              </p>
            );
          })}
        </AdminEditorSection>
      </AdminPageEditorShell>
    );
  }

  if (isPlainObject(value)) {
    return (
      <AdminEditorSection title="Налаштування">
        {Object.entries(value).map(([key, child]) =>
          typeof child === "string" ? (
            <AdminTextField
              key={key}
              label={key}
              value={child}
              onChange={(next) => onChange({ ...value, [key]: next })}
              multiline={child.length > 80}
            />
          ) : (
            <p key={key} className="admin-muted">
              «{key}» — складне поле, відкрийте спеціалізовану сторінку розділу.
            </p>
          ),
        )}
      </AdminEditorSection>
    );
  }

  return <p className="admin-muted">Немає даних для редагування.</p>;
}
