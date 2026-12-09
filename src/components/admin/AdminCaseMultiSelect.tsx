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
  label?: string;
  hint?: string;
};

export function AdminCaseMultiSelect({
  value,
  onChange,
  label = "Кейси на сторінці",
  hint = "Спільний список для UK / EN / RU. Якщо порожньо — сайт сам підбирає кейси за категорією.",
}: Props) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<CaseOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch("/api/admin/covers");
        const json = (await response.json()) as {
          ok?: boolean;
          items?: Array<{ slug: string; title: string; cardSrc?: string; cover?: string; listCover?: string }>;
        };
        if (!response.ok || !json.ok || !Array.isArray(json.items)) {
          if (!cancelled) setError("Не вдалося завантажити список кейсів");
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
  }, []);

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

  const selected = value.map(
    (slug) => bySlug.get(slug) ?? { slug, title: slug, cardSrc: "" },
  );

  const available = useMemo(() => {
    const q = query.trim().toLowerCase();
    return options.filter((item) => {
      if (value.includes(item.slug)) return false;
      if (!q) return true;
      return (
        item.slug.toLowerCase().includes(q) || item.title.toLowerCase().includes(q)
      );
    });
  }, [options, query, value]);

  function add(slug: string) {
    if (value.includes(slug)) return;
    onChange([...value, slug]);
  }

  function remove(slug: string) {
    onChange(value.filter((item) => item !== slug));
  }

  function move(slug: string, delta: -1 | 1) {
    const index = value.indexOf(slug);
    if (index < 0) return;
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= value.length) return;
    const next = [...value];
    const [item] = next.splice(index, 1);
    next.splice(nextIndex, 0, item);
    onChange(next);
  }

  return (
    <div className="admin-case-multi" ref={rootRef}>
      <div className="admin-case-multi-head">
        <div>
          <label className="admin-vis-label" htmlFor={listId}>
            {label}
          </label>
          {hint ? (
            <p className="admin-muted" style={{ margin: "4px 0 0" }}>
              {hint}
            </p>
          ) : null}
        </div>
        <div className="admin-case-multi-actions">
          <span className="admin-muted">
            {value.length ? `Додано: ${value.length}` : "Автопідбір"}
          </span>
          {value.length ? (
            <button
              type="button"
              className="admin-btn admin-btn-secondary"
              onClick={() => onChange([])}
            >
              Очистити
            </button>
          ) : null}
        </div>
      </div>

      {loading && !options.length ? (
        <p className="admin-muted">Завантаження кейсів…</p>
      ) : null}
      {error ? <p className="admin-error">{error}</p> : null}

      {selected.length ? (
        <ul className="admin-case-multi-cards">
          {selected.map((item, index) => (
            <li key={item.slug} className="admin-case-multi-card">
              <div className="admin-case-multi-thumb" aria-hidden={!item.cardSrc}>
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
      ) : (
        <div className="admin-case-multi-empty">
          Поки нічого не вибрано — на сайті покажеться автопідбір. Натисніть «Додати кейс»,
          щоб задати свій список.
        </div>
      )}

      <button
        type="button"
        id={listId}
        className={`admin-case-multi-trigger${open ? " is-open" : ""}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((prev) => !prev)}
      >
        <span>{open ? "Сховати каталог" : "Додати кейс"}</span>
        <span aria-hidden="true">{open ? "▴" : "+"}</span>
      </button>

      {open ? (
        <div className="admin-case-multi-picker" role="dialog" aria-label="Додати кейси">
          <div className="admin-filters" style={{ marginBottom: 12 }}>
            <input
              className="admin-input"
              placeholder="Пошук за назвою або slug…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              autoFocus
            />
          </div>
          {!loading && available.length === 0 ? (
            <p className="admin-muted" style={{ margin: 0 }}>
              {options.length === 0
                ? "Список кейсів порожній."
                : query.trim()
                  ? "Нічого не знайдено."
                  : "Усі доступні кейси вже додані."}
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
