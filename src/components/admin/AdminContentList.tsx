"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AdminCreatePageForm } from "@/components/admin/AdminCreatePageForm";
import type { CmsDocMeta } from "@/cms/registry";
import type { VisibilityKind } from "@/cms/visibility";
import type { CreatePageType } from "@/cms/page-types";

type DocRow = CmsDocMeta & { seeded: boolean };

type Props = {
  docs: DocRow[];
  hidden: Partial<Record<VisibilityKind, string[]>>;
};

type SectionId = "home" | "services" | "cases" | "blog" | "pages";

type PageCard = {
  key: string;
  title: string;
  subtitle?: string;
  href: string;
  previewPath?: string;
  badges?: string[];
  secondary?: Array<{ label: string; href: string }>;
  visibility?: { kind: VisibilityKind; slug: string };
};

const SECTIONS: Array<{
  id: SectionId;
  label: string;
  hint: string;
  createType?: CreatePageType;
  createLabel?: string;
}> = [
  {
    id: "home",
    label: "Головна",
    hint: "Редагуйте головну як на сайті — тексти по мовах, медіа спільні",
  },
  {
    id: "services",
    label: "Послуги",
    hint: "Сторінки послуг у тому ж порядку, що на сайті",
    createType: "service",
    createLabel: "+ Нова послуга",
  },
  {
    id: "cases",
    label: "Кейси",
    hint: "Проєкти: обкладинки, галерея, тексти UK / EN / RU",
    createType: "case",
    createLabel: "+ Новий кейс",
  },
  {
    id: "blog",
    label: "Блог",
    hint: "Статті: обкладинка спільна, тексти по мовах",
    createType: "blog",
    createLabel: "+ Нова стаття",
  },
  {
    id: "pages",
    label: "Сторінки",
    hint: "Окремі CMS-сторінки. Знята галочка ховає сторінку з сайту",
    createType: "page",
    createLabel: "+ Нова сторінка",
  },
];

const SERVICE_TITLES_UK: Record<string, string> = {
  branding: "Брендинг",
  "marketing-360": "Marketing 360",
  graphics: "Графічний дизайн",
  smm: "SMM",
  illustration: "Ілюстрація",
  packaging: "Упаковка",
  "influence-marketing": "Інфлюенс маркетинг",
  identity: "Айдентика",
  naming: "Неймінг",
  positioning: "Позиціонування",
  communication: "Слоган і комунікація",
  "brand-character": "Персонаж бренду",
  "web-development": "Веб-розробка",
  logo: "Логотип",
  brandbook: "Брендбук",
  rebranding: "Ребрендинг",
  "marketing-research": "Маркетингові дослідження",
  "motion-design": "Моушн-дизайн",
  "brand-audit": "Аудит бренду",
  "brand-voice": "Голос бренду",
  "font-design": "Дизайн шрифтів",
  presentations: "Дизайн презентацій",
  labels: "Дизайн етикеток",
  catalogs: "Дизайн каталогів",
  infographics: "Технічна інфографіка",
};

function humanSlug(slug: string): string {
  return SERVICE_TITLES_UK[slug] ?? slug.replace(/-/g, " ");
}

function buildSectionCards(docs: DocRow[], section: SectionId): PageCard[] {
  if (section === "home") {
    return [
      {
        key: "home-ui",
        title: "Головна сторінка",
        subtitle: "Hero, послуги, команда, CTA, SEO",
        href: "/admin/content/dictionary/uk",
        previewPath: "/",
        badges: ["UK · EN · RU"],
      },
      {
        key: "clients",
        title: "Клієнти (логотипи)",
        href: "/admin/content/clients",
        previewPath: "/",
      },
      {
        key: "contact",
        title: "Контакти",
        href: "/admin/content/contact/meta",
        previewPath: "/contact",
        badges: ["UK · EN · RU"],
      },
    ];
  }

  if (section === "services") {
    const serviceMap = new Map<string, { page?: DocRow; seo?: DocRow; text?: DocRow }>();

    for (const doc of docs) {
      const heavy = doc.id.match(/^services\/([^/]+)\/(page|seo)$/);
      if (heavy) {
        const slug = heavy[1]!;
        const kind = heavy[2] as "page" | "seo";
        const row = serviceMap.get(slug) ?? {};
        row[kind] = doc;
        serviceMap.set(slug, row);
        continue;
      }
      const text = doc.id.match(/^text-services\/(.+)$/);
      if (text) {
        const slug = text[1]!;
        const row = serviceMap.get(slug) ?? {};
        row.text = doc;
        serviceMap.set(slug, row);
      }
    }

    const cards: PageCard[] = Array.from(serviceMap.entries())
      .sort(([a], [b]) => humanSlug(a).localeCompare(humanSlug(b), "uk"))
      .map(([slug, row]) => {
        const main = row.page ?? row.text!;
        const secondary: PageCard["secondary"] = [];
        if (row.seo) secondary.push({ label: "SEO", href: `/admin/content/${row.seo.id}` });
        return {
          key: slug,
          title: humanSlug(slug),
          subtitle: `/services/${slug}`,
          href: `/admin/content/${main.id}`,
          previewPath: `/services/${slug}`,
          badges: ["UK · EN · RU"],
          secondary,
          visibility: { kind: "services", slug },
        };
      });

    cards.push(
      {
        key: "services-titles",
        title: "Назви послуг",
        href: "/admin/content/services/titles",
        badges: ["UK · EN · RU"],
      },
      {
        key: "services-index",
        title: "Меню послуг",
        href: "/admin/content/services/index",
        previewPath: "/services",
      },
      {
        key: "services-about",
        title: "Блок About на послугах",
        href: "/admin/content/services/about",
      },
    );

    return cards;
  }

  if (section === "cases") {
    const bodies = docs
      .filter((doc) => doc.id.startsWith("cases/body/"))
      .sort((a, b) => a.title.localeCompare(b.title, "uk"));

    const cards: PageCard[] = bodies.map((doc) => {
      const slug = doc.id.replace("cases/body/", "");
      return {
        key: doc.id,
        title: slug.replace(/-/g, " "),
        subtitle: `/projects/${slug}`,
        href: `/admin/content/${doc.id}`,
        previewPath: doc.previewPath,
        badges: ["UK · EN · RU"],
        secondary: [{ label: "Обкладинки", href: "/admin/covers" }],
        visibility: { kind: "cases", slug },
      };
    });

    cards.push(
      {
        key: "cases-published",
        title: "Порядок кейсів",
        href: "/admin/content/cases/published",
        previewPath: "/projects",
      },
      {
        key: "cases-covers",
        title: "Обкладинки (швидко)",
        href: "/admin/covers",
      },
    );

    return cards;
  }

  const posts = docs
    .filter((doc) => doc.id.startsWith("blog/body/"))
    .sort((a, b) => a.title.localeCompare(b.title, "uk"));

  const cards: PageCard[] = posts.map((doc) => {
    const slug = doc.id.replace("blog/body/", "");
    return {
      key: doc.id,
      title: slug.replace(/-/g, " "),
      subtitle: `/blog/${slug}`,
      href: `/admin/content/${doc.id}`,
      previewPath: doc.previewPath,
      badges: ["UK · EN · RU"],
      visibility: { kind: "blog", slug },
    };
  });

  cards.push({
    key: "blog-meta",
    title: "Meta індексу блогу",
    href: "/admin/content/blog/meta",
    previewPath: "/blog",
    badges: ["UK · EN · RU"],
  });

  return cards;
}

function buildPageCards(docs: DocRow[]): PageCard[] {
  return docs
    .filter((doc) => doc.id.startsWith("pages/") && doc.id !== "pages/index")
    .sort((a, b) => a.title.localeCompare(b.title, "uk"))
    .map((doc) => {
      const slug = doc.id.slice("pages/".length);
      return {
        key: doc.id,
        title: slug.replace(/-/g, " "),
        subtitle: `/pages/${slug}`,
        href: `/admin/content/${doc.id}`,
        previewPath: doc.previewPath,
        badges: ["UK · EN · RU"],
        visibility: { kind: "pages" as const, slug },
      };
    });
}

export function AdminContentList({ docs, hidden }: Props) {
  const [section, setSection] = useState<SectionId>("services");
  const [query, setQuery] = useState("");
  const [hiddenState, setHiddenState] = useState(hidden);
  const [pendingKey, setPendingKey] = useState<string | null>(null);

  const active = SECTIONS.find((item) => item.id === section)!;
  const cards = useMemo(() => {
    const all = section === "pages" ? buildPageCards(docs) : buildSectionCards(docs, section);
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (card) =>
        card.title.toLowerCase().includes(q) ||
        card.subtitle?.toLowerCase().includes(q) ||
        card.key.toLowerCase().includes(q),
    );
  }, [docs, section, query]);

  return (
    <>
      <div className="admin-section-tabs" role="tablist" aria-label="Розділи контенту">
        {SECTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={section === item.id}
            className={`admin-section-tab${section === item.id ? " is-active" : ""}`}
            onClick={() => setSection(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="admin-section-head">
        <div>
          <h2 className="admin-section-title">{active.label}</h2>
          <p className="admin-muted" style={{ margin: 0 }}>
            {active.hint}
          </p>
        </div>
        <div className="admin-section-actions">
          {active.createType ? (
            <AdminCreatePageForm
              defaultType={active.createType}
              buttonLabel={active.createLabel}
              lockType
            />
          ) : null}
        </div>
      </div>

      <div className="admin-filters">
        <input
          className="admin-input"
          placeholder={`Пошук у розділі «${active.label}»…`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="admin-page-grid">
        {cards.map((card) => {
          const visible = card.visibility
            ? !(hiddenState[card.visibility.kind] ?? []).includes(card.visibility.slug)
            : true;
          const toggleKey = card.visibility
            ? `${card.visibility.kind}:${card.visibility.slug}`
            : "";
          return (
          <article key={card.key} className={`admin-page-card${visible ? "" : " is-hidden"}`}>
            <div className="admin-page-card-top">
              <div>
                <h3>
                  <Link href={card.href}>{card.title}</Link>
                </h3>
                {card.subtitle ? <p className="admin-muted">{card.subtitle}</p> : null}
              </div>
              {card.visibility ? (
                <label className="admin-visibility">
                  <input
                    type="checkbox"
                    checked={visible}
                    disabled={pendingKey === toggleKey}
                    onChange={async (event) => {
                      const nextVisible = event.target.checked;
                      const { kind, slug } = card.visibility!;
                      setPendingKey(toggleKey);
                      setHiddenState((prev) => {
                        const list = new Set(prev[kind] ?? []);
                        if (nextVisible) list.delete(slug);
                        else list.add(slug);
                        return { ...prev, [kind]: [...list] };
                      });
                      try {
                        const response = await fetch("/api/admin/visibility", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ kind, slug, visible: nextVisible }),
                        });
                        if (!response.ok) throw new Error("save failed");
                      } catch {
                        setHiddenState((prev) => {
                          const list = new Set(prev[kind] ?? []);
                          if (nextVisible) list.add(slug);
                          else list.delete(slug);
                          return { ...prev, [kind]: [...list] };
                        });
                      } finally {
                        setPendingKey(null);
                      }
                    }}
                  />
                  <span>{visible ? "Показувати" : "Приховано"}</span>
                </label>
              ) : null}
            </div>

            {card.badges?.length ? (
              <div className="admin-page-card-badges">
                {card.badges.map((badge) => (
                  <span key={badge} className="admin-chip">
                    {badge}
                  </span>
                ))}
              </div>
            ) : null}

            <div className="admin-page-card-actions">
              <Link className="admin-btn" href={card.href}>
                Редагувати
              </Link>
              {card.previewPath ? (
                <a
                  className="admin-btn admin-btn-secondary"
                  href={card.previewPath}
                  target="_blank"
                  rel="noreferrer"
                >
                  На сайті
                </a>
              ) : null}
              {card.secondary?.map((item) => (
                <Link
                  key={item.href + item.label}
                  className="admin-btn admin-btn-secondary"
                  href={item.href}
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </article>
          );
        })}
      </div>

      {cards.length === 0 ? <p className="admin-muted">Нічого не знайдено в цьому розділі.</p> : null}
    </>
  );
}
