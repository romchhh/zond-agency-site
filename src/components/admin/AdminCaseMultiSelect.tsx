"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { AdminMediaPreview } from "@/components/admin/AdminMediaPreview";

export type CaseOption = {
  slug: string;
  title: string;
  cardSrc: string;
};

type Props = {
  value: string[];
  onChange: (next: string[]) => void;
  serviceSlug?: string;
};

export function AdminCaseMultiSelect({ value, onChange, serviceSlug }: Props) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<CaseOption[]>([]);
  const [autoSlugs, setAutoSlugs] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const custom = value.length > 0;

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        if (serviceSlug) {
          const response = await fetch(
            `/api/admin/service-cases?slug=${encodeURIComponent(serviceSlug)}`,
          );
          const json = (await response.json()) as {
            ok?: boolean;
            autoSlugs?: string[];
            catalog?: CaseOption[];
          };
          if (!response.ok || !json.ok || !Array.isArray(json.catalog)) {
            if (!cancelled) setError("Не вдалося завантажити кейси");
            return;
          }
          if (!cancelled) {
            setOptions(json.catalog);
            setAutoSlugs(Array.isArray(json.autoSlugs) ? json.autoSlugs : []);
          }
          return;
        }

        const response = await fetch("/api/admin/covers");
        const json = (await response.json()) as {
          ok?: boolean;
          items?: Array<{
            slug: string;
            title: string;
            cardSrc?: string;
            cover?: string;
            listCover?: string;
          }>;
        };
        if (!response.ok || !json.ok || !Array.isArray(json.items)) {
          if (!cancelled) setError("Не вдалося завантажити кейси");
          return;
        }
        if (!cancelled) {
          setOptions(
            json.items.map((item) => ({
              slug: item.slug,
              title: item.title || item.slug,
              cardSrc: item.cardSrc || item.listCover || item.cover || "",
            })),
          );
          setAutoSlugs([]);
        }
      } catch {
        if (!cancelled) setError("Помилка мережі");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [serviceSlug]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const bySlug = useMemo(() => {
    const map = new Map<string, CaseOption>();
    for (const option of options) map.set(option.slug, option);
    return map;
  }, [options]);

  const displaySlugs = custom ? value : autoSlugs;
  const selected = displaySlugs.map(
    (slug) => bySlug.get(slug) ?? { slug, title: slug, cardSrc: "" },
  );

  const available = useMemo(() => {
    const q = query.trim().toLowerCase();
    const taken = new Set(displaySlugs);
    return options.filter((item) => {
      if (taken.has(item.slug)) return false;
      if (!q) return true;
      return (
        item.slug.toLowerCase().includes(q) || item.title.toLowerCase().includes(q)
      );
    });
  }, [options, query, displaySlugs]);

  function ensureCustom(base: string[] = displaySlugs): string[] {
    if (custom) return value;
    onChange(base);
    return base;
  }

  function add(slug: string) {
    const base = ensureCustom();
    if (base.includes(slug)) return;
    onChange([...base, slug]);
  }

  function remove(slug: string) {
    const base = ensureCustom();
    onChange(base.filter((item) => item !== slug));
  }

  function move(slug: string, delta: -1 | 1) {
    const base = ensureCustom();
    const index = base.indexOf(slug);
    if (index < 0) return;
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= base.length) return;
    const next = [...base];
    const [item] = next.splice(index, 1);
    next.splice(nextIndex, 0, item);
    onChange(next);
  }

  return (
    <div className="admin-case-multi" ref={rootRef}>
      <div className="admin-case-multi-toolbar">
        <span className={`admin-case-multi-badge${custom ? " is-custom" : ""}`}>
          {custom ? `Закріплено · ${value.length}` : `Зараз на сайті · авто · ${selected.length}`}
        </span>
        {custom ? (
          <button
            type="button"
            className="admin-btn admin-btn-secondary"
            onClick={() => onChange([])}
          >
            Повернути автопідбір
          </button>
        ) : null}
      </div>

      {loading && !options.length ? (
        <p className="admin-muted">Завантаження кейсів…</p>
      ) : null}
      {error ? <p className="admin-error">{error}</p> : null}

      {selected.length ? (
        <ul className="admin-case-multi-cards">
          {selected.map((item, index) => (
            <li key={item.slug} className="admin-case-multi-card">
              <div className="admin-case-multi-thumb">
                <AdminMediaPreview value={item.cardSrc} emptyLabel="Немає фото" />
              </div>
              <div className="admin-case-multi-card-body">
                <div className="admin-case-multi-card-copy">
                  <strong>{item.title}</strong>
                  <code>{item.slug}</code>
                </div>
                <div className="admin-case-multi-card-controls">
                  <button
                    type="button"
                    className="admin-btn admin-btn-secondary"
                    disabled={index === 0}
                    aria-label="Вище"
                    onClick={() => move(item.slug, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="admin-btn admin-btn-secondary"
                    disabled={index === selected.length - 1}
                    aria-label="Нижче"
                    onClick={() => move(item.slug, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="admin-btn admin-btn-secondary"
                    onClick={() => remove(item.slug)}
                  >
                    Прибрати
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : !loading ? (
        <div className="admin-case-multi-empty">Немає кейсів для показу.</div>
      ) : null}

      <button
        type="button"
        id={listId}
        className={`admin-case-multi-trigger${open ? " is-open" : ""}`}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span>{open ? "Сховати каталог" : "Додати кейс"}</span>
        <span aria-hidden="true">{open ? "▴" : "+"}</span>
      </button>

      {open ? (
        <div className="admin-case-multi-picker">
          <input
            className="admin-input"
            placeholder="Пошук кейсу…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoFocus
          />
          {!loading && available.length === 0 ? (
            <p className="admin-muted" style={{ margin: "10px 0 0" }}>
              {query.trim() ? "Нічого не знайдено." : "Усі доступні кейси вже в списку."}
            </p>
          ) : null}
          <div className="admin-case-multi-picker-grid">
            {available.map((item) => (
              <button
                key={item.slug}
                type="button"
                className="admin-case-multi-pick"
                onClick={() => add(item.slug)}
              >
                <span className="admin-case-multi-thumb">
                  <AdminMediaPreview value={item.cardSrc} emptyLabel="Немає фото" />
                </span>
                <span className="admin-case-multi-pick-copy">
                  <strong>{item.title}</strong>
                  <code>{item.slug}</code>
                  <span className="admin-case-multi-pick-add">Додати</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
