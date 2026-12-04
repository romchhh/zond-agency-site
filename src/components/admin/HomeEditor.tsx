"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AdminMediaField } from "@/components/admin/AdminMediaField";
import {
  AdminEditorSection,
  AdminPageEditorShell,
  AdminTextField,
} from "@/components/admin/AdminPageEditorShell";
import { locales, type Locale } from "@/i18n/config";
import { fanOutDictionaryMedia } from "@/lib/admin/sync-shared-media";

type Props = {
  value: unknown;
  localeDocId: string;
  onChange: (next: unknown) => void;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export function HomeEditor({ value, localeDocId, onChange }: Props) {
  const router = useRouter();
  const locale = (localeDocId.split("/").pop() as Locale) || "uk";
  const copy = isPlainObject(value) ? value : {};
  const [homeSeo, setHomeSeo] = useState<Record<string, unknown>>({});

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const seoRes = await fetch(`/api/admin/cms?id=${encodeURIComponent("home-seo")}`);
      const seoJson = (await seoRes.json()) as { data?: unknown };
      if (!cancelled && isPlainObject(seoJson.data)) setHomeSeo(seoJson.data);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function setNested(path: string[], nextValue: unknown) {
    const draft = structuredClone(copy);
    let cursor: Record<string, unknown> = draft;
    for (let i = 0; i < path.length - 1; i += 1) {
      const key = path[i]!;
      if (!isPlainObject(cursor[key])) cursor[key] = {};
      cursor = cursor[key] as Record<string, unknown>;
    }
    cursor[path[path.length - 1]!] = nextValue;
    onChange(draft);
  }

  async function syncMediaToOtherLocales(nextCopy: Record<string, unknown>) {
    const others: Partial<Record<Locale, Record<string, unknown>>> = { [locale]: nextCopy };
    await Promise.all(
      locales.map(async (loc) => {
        if (loc === locale) return;
        const response = await fetch(`/api/admin/cms?id=${encodeURIComponent(`dictionary/${loc}`)}`);
        const json = (await response.json()) as { data?: unknown };
        if (isPlainObject(json.data)) others[loc] = json.data;
      }),
    );
    const synced = fanOutDictionaryMedia(others, locale);
    await Promise.all(
      locales.map(async (loc) => {
        if (loc === locale) return;
        const data = synced[loc];
        if (!data) return;
        await fetch("/api/admin/cms", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: `dictionary/${loc}`, data }),
        });
      }),
    );
  }

  function setMediaNested(path: string[], nextValue: unknown) {
    const draft = structuredClone(copy);
    let cursor: Record<string, unknown> = draft;
    for (let i = 0; i < path.length - 1; i += 1) {
      const key = path[i]!;
      if (!isPlainObject(cursor[key])) cursor[key] = {};
      cursor = cursor[key] as Record<string, unknown>;
    }
    cursor[path[path.length - 1]!] = nextValue;
    onChange(draft);
    void syncMediaToOtherLocales(draft);
  }

  const hero = isPlainObject(copy.hero) ? copy.hero : {};
  const mission = isPlainObject(copy.mission) ? copy.mission : {};
  const projects = isPlainObject(copy.projects) ? copy.projects : {};
  const services = isPlainObject(copy.services) ? copy.services : {};
  const serviceItems = asArray<Record<string, unknown>>(services.items);
  const team = isPlainObject(copy.team) ? copy.team : {};
  const teamItems = asArray<Record<string, unknown>>(team.items);
  const cta = isPlainObject(copy.cta) ? copy.cta : {};
  const form = isPlainObject(copy.consultationForm) ? copy.consultationForm : {};
  const seoLocaleBlocks = asArray<Record<string, unknown>>(homeSeo[locale]);

  async function saveHomeSeo(nextBlocks: Record<string, unknown>[]) {
    const nextSeo = { ...homeSeo, [locale]: nextBlocks };
    setHomeSeo(nextSeo);
    await fetch("/api/admin/cms", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: "home-seo", data: nextSeo }),
    });
  }

  return (
    <AdminPageEditorShell
      locale={locale}
      onLocaleChange={(next) => {
        router.push(`/admin/content/dictionary/${next}`);
      }}
    >
      <AdminEditorSection title="Hero">
        <AdminTextField
          label="Слоган"
          value={asString(hero.slogan)}
          onChange={(slogan) => setNested(["hero", "slogan"], slogan)}
        />
        <AdminTextField
          label="Кнопка послуг"
          value={asString(hero.services)}
          onChange={(servicesLabel) => setNested(["hero", "services"], servicesLabel)}
        />
        <AdminTextField
          label="Кнопка «Більше»"
          value={asString(hero.more)}
          onChange={(more) => setNested(["hero", "more"], more)}
        />
      </AdminEditorSection>

      <AdminEditorSection title="Місія / проєкти">
        <AdminTextField
          label="Місія — заголовок"
          value={asString(mission.title)}
          onChange={(title) => setNested(["mission", "title"], title)}
        />
        <AdminTextField
          label="Місія — текст"
          value={asString(mission.text)}
          onChange={(text) => setNested(["mission", "text"], text)}
          multiline
        />
        <AdminTextField
          label="Проєкти — заголовок"
          value={asString(projects.title)}
          onChange={(title) => setNested(["projects", "title"], title)}
        />
      </AdminEditorSection>

      <AdminEditorSection
        title="Послуги на головній"
        description="Назви по мовах. Фото карток спільні для UK / EN / RU."
      >
        <AdminTextField
          label="Заголовок секції"
          value={asString(services.title)}
          onChange={(title) => setNested(["services", "title"], title)}
        />
        {serviceItems.map((item, index) => (
          <div key={index} className="admin-editor-block-card">
            <strong>
              {asString(item.index)} · {asString(item.title) || `Картка ${index + 1}`}
            </strong>
            <AdminTextField
              label="Назва"
              value={asString(item.title)}
              onChange={(title) => {
                const next = [...serviceItems];
                next[index] = { ...item, title };
                setNested(["services", "items"], next);
              }}
            />
            <AdminTextField
              label="Опис"
              value={asString(item.description)}
              onChange={(description) => {
                const next = [...serviceItems];
                next[index] = { ...item, description };
                setNested(["services", "items"], next);
              }}
              multiline
              rows={2}
            />
            <AdminMediaField
              label="Фото / іконка"
              value={asString(item.image)}
              onChange={(image) => {
                const next = [...serviceItems];
                next[index] = { ...item, image };
                setMediaNested(["services", "items"], next);
              }}
            />
          </div>
        ))}
      </AdminEditorSection>

      <AdminEditorSection title="Команда">
        <AdminTextField
          label="Заголовок"
          value={asString(team.title)}
          onChange={(title) => setNested(["team", "title"], title)}
        />
        {teamItems.map((person, index) => (
          <div key={index} className="admin-editor-block-card">
            <AdminTextField
              label="Ім'я"
              value={asString(person.name)}
              onChange={(name) => {
                const next = [...teamItems];
                next[index] = { ...person, name };
                setNested(["team", "items"], next);
              }}
            />
            <AdminTextField
              label="Роль"
              value={asString(person.role)}
              onChange={(role) => {
                const next = [...teamItems];
                next[index] = { ...person, role };
                setNested(["team", "items"], next);
              }}
            />
            <AdminMediaField
              label="Фото"
              value={asString(person.image)}
              onChange={(image) => {
                const next = [...teamItems];
                next[index] = { ...person, image };
                setMediaNested(["team", "items"], next);
              }}
            />
          </div>
        ))}
      </AdminEditorSection>

      <AdminEditorSection title="CTA / форма">
        <AdminTextField
          label="CTA заголовок"
          value={asString(cta.title)}
          onChange={(title) => setNested(["cta", "title"], title)}
        />
        <AdminTextField
          label="CTA текст"
          value={asString(cta.text)}
          onChange={(text) => setNested(["cta", "text"], text)}
          multiline
        />
        <AdminTextField
          label="Форма — заголовок"
          value={asString(form.title)}
          onChange={(title) => setNested(["consultationForm", "title"], title)}
        />
        <AdminTextField
          label="Форма — submit"
          value={asString(form.submit)}
          onChange={(submit) => setNested(["consultationForm", "submit"], submit)}
        />
      </AdminEditorSection>

      <AdminEditorSection title="SEO блоки головної">
        {seoLocaleBlocks.map((block, index) => (
          <div key={index} className="admin-editor-block-card">
            <AdminTextField
              label={`Тип (${asString(block.type)})`}
              value={asString(block.type)}
              onChange={(type) => {
                const next = [...seoLocaleBlocks];
                next[index] = { ...block, type };
                void saveHomeSeo(next);
              }}
            />
            {"text" in block ? (
              <AdminTextField
                label="Текст"
                value={asString(block.text)}
                onChange={(text) => {
                  const next = [...seoLocaleBlocks];
                  next[index] = { ...block, text };
                  void saveHomeSeo(next);
                }}
                multiline
              />
            ) : null}
            {Array.isArray(block.items) ? (
              <AdminTextField
                label="Пункти (по рядку)"
                value={(block.items as string[]).join("\n")}
                onChange={(text) => {
                  const next = [...seoLocaleBlocks];
                  next[index] = {
                    ...block,
                    items: text.split("\n").map((line) => line.trimEnd()),
                  };
                  void saveHomeSeo(next);
                }}
                multiline
              />
            ) : null}
          </div>
        ))}
        {!seoLocaleBlocks.length ? (
          <p className="admin-muted">SEO-блоків для {locale.toUpperCase()} немає.</p>
        ) : null}
      </AdminEditorSection>
    </AdminPageEditorShell>
  );
}
