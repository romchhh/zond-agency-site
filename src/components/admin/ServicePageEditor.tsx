"use client";

import { useState } from "react";
import { AdminCaseMultiSelect } from "@/components/admin/AdminCaseMultiSelect";
import { AdminMediaField } from "@/components/admin/AdminMediaField";
import {
  AdminEditorSection,
  AdminPageEditorShell,
  AdminTextField,
} from "@/components/admin/AdminPageEditorShell";
import { locales, type Locale } from "@/i18n/config";
import { fanOutLocaleMapMedia, overlaySharedMedia } from "@/lib/admin/sync-shared-media";

type Props = {
  value: unknown;
  onChange: (next: unknown) => void;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function localeBucket(doc: Record<string, unknown>, locale: Locale): Record<string, unknown> {
  return isPlainObject(doc[locale]) ? (doc[locale] as Record<string, unknown>) : {};
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

/** text-services/{slug} docs use { heroImage, page, seo }; heavy services use { uk, en, ru }. */
function isTextServiceShape(doc: Record<string, unknown>): boolean {
  return (
    isPlainObject(doc.page) &&
    !locales.some((locale) => isPlainObject(doc[locale]))
  );
}

function resolveLocaleCopy(
  doc: Record<string, unknown>,
  locale: Locale,
): Record<string, unknown> {
  if (isTextServiceShape(doc)) {
    const page = doc.page as Record<string, unknown>;
    return isPlainObject(page[locale]) ? (page[locale] as Record<string, unknown>) : {};
  }
  return localeBucket(doc, locale);
}

export function ServicePageEditor({ value, onChange }: Props) {
  const [locale, setLocale] = useState<Locale>("uk");
  const doc = isPlainObject(value) ? value : {};
  const copy = resolveLocaleCopy(doc, locale);
  const caseSlugs = asStringArray(doc.caseSlugs);

  function commitLocale(nextLocaleData: Record<string, unknown>, mediaChanged = false) {
    if (isTextServiceShape(doc)) {
      const page = isPlainObject(doc.page) ? { ...(doc.page as Record<string, unknown>) } : {};
      page[locale] = nextLocaleData;
      if (mediaChanged) {
        for (const other of locales) {
          if (other === locale) continue;
          const otherCopy = isPlainObject(page[other])
            ? (page[other] as Record<string, unknown>)
            : {};
          page[other] = overlaySharedMedia(otherCopy, nextLocaleData) as Record<string, unknown>;
        }
      }
      onChange({ ...doc, page });
      return;
    }
    const nextDoc: Record<string, unknown> = {
      ...doc,
      [locale]: nextLocaleData,
    };
    onChange(mediaChanged ? fanOutLocaleMapMedia(nextDoc, locale) : nextDoc);
  }

  function setField(key: string, next: unknown, mediaChanged = false) {
    commitLocale({ ...copy, [key]: next }, mediaChanged);
  }

  function setSharedMediaField(key: string, next: string) {
    commitLocale({ ...copy, [key]: next }, true);
  }

  function setCaseSlugs(next: string[]) {
    onChange({ ...doc, caseSlugs: next });
  }

  const includeCards = asArray<Record<string, unknown>>(copy.includeCards);
  const items = asArray<Record<string, unknown>>(copy.items);
  const products = asArray<Record<string, unknown>>(copy.products);
  const process = asArray<Record<string, unknown>>(copy.process);
  const stats = asArray<Record<string, unknown>>(copy.stats);
  const faq = asArray<Record<string, unknown>>(copy.faq);
  const cardList = includeCards.length ? includeCards : items;
  const cardKey = includeCards.length ? "includeCards" : "items";

  return (
    <AdminPageEditorShell locale={locale} onLocaleChange={setLocale}>
      <AdminEditorSection
        title="Кейси на цій послузі"
        description="Додайте проєкти з фото. Порядок у списку = порядок на сайті."
      >
        <AdminCaseMultiSelect value={caseSlugs} onChange={setCaseSlugs} />
        <AdminTextField
          label="Заголовок блоку кейсів"
          value={asString(copy.casesTitle)}
          onChange={(casesTitle) => setField("casesTitle", casesTitle)}
        />
        <AdminTextField
          label="Підзаголовок блоку кейсів"
          value={asString(copy.casesSubtitle)}
          onChange={(casesSubtitle) => setField("casesSubtitle", casesSubtitle)}
        />
      </AdminEditorSection>

      <AdminEditorSection title="Hero" description="Головний екран послуги">
        <AdminTextField
          label="Eyebrow"
          value={asString(copy.eyebrow)}
          onChange={(eyebrow) => setField("eyebrow", eyebrow)}
        />
        <AdminTextField
          label="Заголовок"
          value={asString(copy.title)}
          onChange={(title) => setField("title", title)}
        />
        <AdminTextField
          label="Акцент у заголовку"
          value={asString(copy.titleAccent)}
          onChange={(titleAccent) => setField("titleAccent", titleAccent)}
        />
        <AdminTextField
          label="Лід"
          value={asString(copy.lead)}
          onChange={(lead) => setField("lead", lead)}
          multiline
        />
        <AdminTextField
          label="Підзаголовок"
          value={asString(copy.sub)}
          onChange={(sub) => setField("sub", sub)}
          multiline
        />
        <AdminTextField
          label="CTA"
          value={asString(copy.cta)}
          onChange={(cta) => setField("cta", cta)}
        />
        <AdminMediaField
          label="Головне фото"
          value={asString(copy.heroImage)}
          hint="Спільне для UK / EN / RU"
          onChange={(heroImage) => setSharedMediaField("heroImage", heroImage)}
        />
        <AdminTextField
          label="Alt головного фото"
          value={asString(copy.heroAlt)}
          onChange={(heroAlt) => setField("heroAlt", heroAlt)}
        />
        <AdminTextField
          label="Підпис під фото"
          value={asString(copy.heroCaption)}
          onChange={(heroCaption) => setField("heroCaption", heroCaption)}
        />
      </AdminEditorSection>

      <AdminEditorSection title="Метрики">
        <AdminTextField
          label="Заголовок блоку"
          value={asString(copy.metricsTitle)}
          onChange={(metricsTitle) => setField("metricsTitle", metricsTitle)}
        />
        {stats.map((stat, index) => (
          <div key={index} className="admin-editor-block-card">
            <AdminTextField
              label={`Значення ${index + 1}`}
              value={asString(stat.value)}
              onChange={(value) => {
                const next = [...stats];
                next[index] = { ...stat, value };
                setField("stats", next);
              }}
            />
            <AdminTextField
              label="Підпис"
              value={asString(stat.label)}
              onChange={(label) => {
                const next = [...stats];
                next[index] = { ...stat, label };
                setField("stats", next);
              }}
            />
          </div>
        ))}
      </AdminEditorSection>

      <AdminEditorSection
        title="Що входить / картки"
        description="Текст — по мовах. Фото спільні."
      >
        <AdminTextField
          label="Заголовок секції"
          value={asString(copy.includesTitle)}
          onChange={(includesTitle) => setField("includesTitle", includesTitle)}
        />
        <AdminTextField
          label="Підзаголовок"
          value={asString(copy.includesSubtitle)}
          onChange={(includesSubtitle) => setField("includesSubtitle", includesSubtitle)}
        />
        {cardList.map((card, index) => (
          <div key={index} className="admin-editor-block-card">
            <strong>Картка {asString(card.index) || index + 1}</strong>
            <AdminTextField
              label="Заголовок"
              value={asString(card.title)}
              onChange={(title) => {
                const next = [...cardList];
                next[index] = { ...card, title };
                setField(cardKey, next);
              }}
            />
            <AdminTextField
              label="Опис"
              value={asString(card.description)}
              onChange={(description) => {
                const next = [...cardList];
                next[index] = { ...card, description };
                setField(cardKey, next);
              }}
              multiline
            />
            <AdminMediaField
              label="Фото"
              value={asString(card.image)}
              onChange={(image) => {
                const next = [...cardList];
                next[index] = { ...card, image };
                setField(cardKey, next, true);
              }}
            />
            <AdminTextField
              label="Alt"
              value={asString(card.alt)}
              onChange={(alt) => {
                const next = [...cardList];
                next[index] = { ...card, alt };
                setField(cardKey, next);
              }}
            />
          </div>
        ))}
      </AdminEditorSection>

      {products.length ? (
        <AdminEditorSection title="Галерея / продукти">
          {products.map((product, index) => (
            <div key={index} className="admin-editor-block-card">
              <AdminMediaField
                label={`Фото ${index + 1}`}
                value={asString(product.src)}
                onChange={(src) => {
                  const next = [...products];
                  next[index] = { ...product, src };
                  setField("products", next, true);
                }}
              />
              <AdminTextField
                label="Підпис"
                value={asString(product.caption)}
                onChange={(caption) => {
                  const next = [...products];
                  next[index] = { ...product, caption };
                  setField("products", next);
                }}
              />
              <AdminTextField
                label="Alt"
                value={asString(product.alt)}
                onChange={(alt) => {
                  const next = [...products];
                  next[index] = { ...product, alt };
                  setField("products", next);
                }}
              />
            </div>
          ))}
        </AdminEditorSection>
      ) : null}

      {process.length ? (
        <AdminEditorSection title="Процес">
          <AdminTextField
            label="Заголовок"
            value={asString(copy.processTitle)}
            onChange={(processTitle) => setField("processTitle", processTitle)}
          />
          {process.map((step, index) => (
            <div key={index} className="admin-editor-block-card">
              <AdminTextField
                label={`Крок ${asString(step.index) || index + 1}`}
                value={asString(step.title)}
                onChange={(title) => {
                  const next = [...process];
                  next[index] = { ...step, title };
                  setField("process", next);
                }}
              />
              <AdminTextField
                label="Опис"
                value={asString(step.description)}
                onChange={(description) => {
                  const next = [...process];
                  next[index] = { ...step, description };
                  setField("process", next);
                }}
                multiline
              />
              {"image" in step ? (
                <AdminMediaField
                  label="Фото кроку"
                  value={asString(step.image)}
                  onChange={(image) => {
                    const next = [...process];
                    next[index] = { ...step, image };
                    setField("process", next, true);
                  }}
                />
              ) : null}
            </div>
          ))}
        </AdminEditorSection>
      ) : null}

      <AdminEditorSection title="FAQ і фінал">
        <AdminTextField
          label="Заголовок форми / фіналу"
          value={asString(copy.formTitle) || asString(copy.finalTitle)}
          onChange={(text) => {
            if ("formTitle" in copy) setField("formTitle", text);
            else setField("finalTitle", text);
          }}
        />
        <AdminTextField
          label="Опис форми / фіналу"
          value={asString(copy.formDescription) || asString(copy.finalCopy)}
          onChange={(text) => {
            if ("formDescription" in copy) setField("formDescription", text);
            else setField("finalCopy", text);
          }}
          multiline
        />
        {faq.map((item, index) => (
          <div key={index} className="admin-editor-block-card">
            <AdminTextField
              label={`Питання ${index + 1}`}
              value={asString(item.question)}
              onChange={(question) => {
                const next = [...faq];
                next[index] = { ...item, question };
                setField("faq", next);
              }}
            />
            <AdminTextField
              label="Відповідь"
              value={asString(item.answer)}
              onChange={(answer) => {
                const next = [...faq];
                next[index] = { ...item, answer };
                setField("faq", next);
              }}
              multiline
            />
          </div>
        ))}
      </AdminEditorSection>

      <AdminEditorSection title="Синхронізація медіа">
        <button
          type="button"
          className="admin-btn admin-btn-secondary"
          onClick={() => {
            if (isTextServiceShape(doc)) {
              const page = isPlainObject(doc.page)
                ? { ...(doc.page as Record<string, unknown>) }
                : {};
              page[locale] = copy;
              for (const loc of locales) {
                if (loc === locale) continue;
                const other = isPlainObject(page[loc])
                  ? (page[loc] as Record<string, unknown>)
                  : {};
                page[loc] = overlaySharedMedia(other, copy) as Record<string, unknown>;
              }
              onChange({ ...doc, page });
              return;
            }
            // force current locale media onto others
            const next = { ...doc, [locale]: copy };
            for (const loc of locales) {
              if (loc === locale) continue;
              const other = localeBucket(doc, loc);
              next[loc] = overlaySharedMedia(other, copy) as Record<string, unknown>;
            }
            onChange(fanOutLocaleMapMedia(next, locale));
          }}
        >
          Застосувати медіа {locale.toUpperCase()} до всіх мов
        </button>
      </AdminEditorSection>
    </AdminPageEditorShell>
  );
}
