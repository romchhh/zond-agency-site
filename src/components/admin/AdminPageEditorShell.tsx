"use client";

import type { ReactNode } from "react";
import { locales, type Locale } from "@/i18n/config";

const LOCALE_LABEL: Record<Locale, string> = {
  uk: "Українська",
  en: "English",
  ru: "Русский",
};

type Props = {
  locale: Locale;
  onLocaleChange: (locale: Locale) => void;
  sharedNote?: string;
  children: ReactNode;
};

export function AdminPageEditorShell({
  locale,
  onLocaleChange,
  sharedNote = "Медіа спільні для всіх мов. Тексти — окремо для кожної.",
  children,
}: Props) {
  return (
    <div className="admin-page-editor">
      <div className="admin-tabs" role="tablist" aria-label="Мова">
        {locales.map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={locale === item}
            className={`admin-tab${locale === item ? " is-active" : ""}`}
            onClick={() => onLocaleChange(item)}
          >
            {LOCALE_LABEL[item]}
          </button>
        ))}
      </div>
      {sharedNote ? (
        <p className="admin-muted" style={{ marginTop: 0 }}>
          {sharedNote}
        </p>
      ) : null}
      <div className="admin-page-editor-body">{children}</div>
    </div>
  );
}

export function AdminEditorSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="admin-editor-section">
      <header className="admin-editor-section-head">
        <h2>{title}</h2>
        {description ? <p className="admin-muted">{description}</p> : null}
      </header>
      <div className="admin-editor-section-body">{children}</div>
    </section>
  );
}

export function AdminTextField({
  label,
  value,
  onChange,
  multiline = false,
  rows = 3,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  multiline?: boolean;
  rows?: number;
}) {
  return (
    <label className="admin-vis-field">
      <span className="admin-vis-label">{label}</span>
      {multiline ? (
        <textarea
          className="admin-textarea"
          rows={rows}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input className="admin-input" value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  );
}
