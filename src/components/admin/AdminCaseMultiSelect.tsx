"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

export type CaseOption = {
  slug: string;
  title: string;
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
  hint = "Спільний список для всіх мов. Порожній список = автоматичний підбір за категорією.",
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
          items?: Array<{ slug: string; title: string }>;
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (item) =>
        item.slug.toLowerCase().includes(q) || item.title.toLowerCase().includes(q),
    );
  }, [options, query]);

  const selected = value
    .map((slug) => bySlug.get(slug) ?? { slug, title: slug })
    .filter(Boolean);

  function toggle(slug: string) {
    if (value.includes(slug)) {
      onChange(value.filter((item) => item !== slug));
      return;
    }
    onChange([...value, slug]);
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
          {hint ? <p className="admin-muted" style={{ margin: "4px 0 0" }}>{hint}</p> : null}
        </div>
        <div className="admin-case-multi-actions">
          <span className="admin-muted">{value.length ? `Обрано: ${value.length}` : "Автопідбір"}</span>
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

      {selected.length ? (
        <ul className="admin-case-multi-selected">
          {selected.map((item, index) => (
            <li key={item.slug}>
              <span className="admin-case-multi-selected-copy">
                <strong>{item.title}</strong>
                <code>{item.slug}</code>
              </span>
              <span className="admin-case-multi-selected-controls">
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
                  aria-label="Прибрати"
                  onClick={() => toggle(item.slug)}
                >
                  ×
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      <button
        type="button"
        id={listId}
        className={`admin-case-multi-trigger${open ? " is-open" : ""}`}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((prev) => !prev)}
      >
        <span>{open ? "Сховати список кейсів" : "Обрати кейси…"}</span>
        <span aria-hidden="true">{open ? "▴" : "▾"}</span>
      </button>

      {open ? (
        <div className="admin-case-multi-dropdown" role="listbox" aria-multiselectable="true">
          <div className="admin-filters" style={{ marginBottom: 10 }}>
            <input
              className="admin-input"
              placeholder="Пошук кейсу…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              autoFocus
            />
          </div>
          {loading ? <p className="admin-muted">Завантаження…</p> : null}
          {error ? <p className="admin-error">{error}</p> : null}
          {!loading && !error && filtered.length === 0 ? (
            <p className="admin-muted">Нічого не знайдено.</p>
          ) : null}
          <ul className="admin-case-multi-options">
            {filtered.map((item) => {
              const checked = value.includes(item.slug);
              return (
                <li key={item.slug}>
                  <label className={`admin-case-multi-option${checked ? " is-checked" : ""}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(item.slug)}
                    />
                    <span>
                      <strong>{item.title}</strong>
                      <code>{item.slug}</code>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
