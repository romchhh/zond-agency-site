"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { BlogPostEditor } from "@/components/admin/BlogPostEditor";
import { CasePageEditor } from "@/components/admin/CasePageEditor";
import { CmsVisualEditor } from "@/components/admin/CmsVisualEditor";
import { HomeEditor } from "@/components/admin/HomeEditor";
import { ServicePageEditor } from "@/components/admin/ServicePageEditor";
import { SimpleSettingsEditor } from "@/components/admin/SimpleSettingsEditor";
import { useSetMediaVersion } from "@/components/MediaVersionProvider";
import type { CmsDocMeta } from "@/cms/registry";

type Props = {
  meta: CmsDocMeta;
  initialData: unknown;
};

function pickEditor(meta: CmsDocMeta) {
  if (meta.id.startsWith("cases/body/")) return "case";
  if (meta.id.match(/^services\/[^/]+\/page$/) || meta.id.startsWith("text-services/")) {
    return "service";
  }
  if (meta.id.startsWith("blog/body/")) return "blog";
  if (meta.id.startsWith("dictionary/")) return "home";
  if (
    meta.id === "cases/published" ||
    meta.id === "blog/meta" ||
    meta.id === "contact/meta" ||
    meta.id === "services/titles" ||
    meta.id === "services/index" ||
    meta.id === "services/about" ||
    meta.id.match(/^services\/[^/]+\/seo$/) ||
    meta.id === "home-seo" ||
    meta.id === "clients"
  ) {
    return "settings";
  }
  return "fallback";
}

export function AdminContentEditor({ meta, initialData }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const setMediaVersion = useSetMediaVersion();
  const showDevJson = searchParams.get("dev") === "1";
  const [data, setData] = useState<unknown>(initialData ?? {});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const editorKind = pickEditor(meta);

  useEffect(() => {
    setData(initialData ?? {});
    setDirty(false);
  }, [meta.id, initialData]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (!saving && dirty) void save();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saving, dirty, data]);

  function markDirty(next: unknown) {
    setData(next);
    setDirty(true);
    setMessage(null);
  }

  function save() {
    setSaving(true);
    setProgress(8);
    setMessage(null);
    setError(null);

    const body = JSON.stringify({ id: meta.id, data });
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", "/api/admin/cms");
    xhr.setRequestHeader("Content-Type", "application/json");
    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable) return;
      const ratio = event.loaded / event.total;
      setProgress(Math.max(12, Math.min(78, Math.round(ratio * 78))));
    };
    xhr.onerror = () => {
      setError("Помилка мережі");
      setSaving(false);
      setProgress(0);
    };
    xhr.onload = () => {
      setProgress(92);
      let json: { ok?: boolean; error?: string; mediaVersion?: string } = {};
      try {
        json = JSON.parse(xhr.responseText) as {
          ok?: boolean;
          error?: string;
          mediaVersion?: string;
        };
      } catch {
        json = {};
      }
      if (xhr.status < 200 || xhr.status >= 300 || !json.ok) {
        setError(json.error || "Не вдалося зберегти");
        setSaving(false);
        setProgress(0);
        return;
      }
      if (json.mediaVersion) setMediaVersion(json.mediaVersion);
      setProgress(100);
      setDirty(false);
      setMessage("Збережено. Медіа-кеш оновлено — оновіть сторінку сайту.");
      router.refresh();
      window.setTimeout(() => {
        setSaving(false);
        setProgress(0);
      }, 700);
    };
    xhr.send(body);
  }

  return (
    <>
      <div className="admin-editor-top">
        <p className="admin-muted" style={{ margin: 0 }}>
          <Link href="/admin/content">← Контент</Link>
          {meta.previewPath ? (
            <>
              {" · "}
              <a href={meta.previewPath} target="_blank" rel="noreferrer">
                Відкрити на сайті
              </a>
            </>
          ) : null}
        </p>
        {dirty ? <span className="admin-badge">не збережено</span> : null}
      </div>

      {error ? <p className="admin-error">{error}</p> : null}
      {message ? <p className="admin-toast">{message}</p> : null}

      <div className="admin-panel admin-panel--editor">
        {editorKind === "case" ? (
          <CasePageEditor value={data} onChange={markDirty} />
        ) : null}
        {editorKind === "service" ? (
          <ServicePageEditor
            value={data}
            onChange={markDirty}
            serviceSlug={
              meta.id.match(/^services\/([^/]+)\/page$/)?.[1] ||
              meta.id.match(/^text-services\/(.+)$/)?.[1] ||
              undefined
            }
          />
        ) : null}
        {editorKind === "blog" ? (
          <BlogPostEditor
            value={data}
            slugHint={meta.id.replace("blog/body/", "")}
            onChange={markDirty}
          />
        ) : null}
        {editorKind === "home" ? (
          <HomeEditor value={data} localeDocId={meta.id} onChange={markDirty} />
        ) : null}
        {editorKind === "settings" ? (
          <SimpleSettingsEditor
            value={data}
            docId={meta.id}
            localeMap={meta.localeMap}
            onChange={markDirty}
          />
        ) : null}
        {editorKind === "fallback" ? (
          <CmsVisualEditor
            value={data}
            docId={meta.id}
            localeMap={meta.localeMap}
            showAdvancedJson={showDevJson}
            onChange={markDirty}
          />
        ) : null}
      </div>

      <div className="admin-sticky-actions">
        <div className="admin-sticky-actions-inner">
          <span className="admin-muted">
            {saving
              ? `Оновлення ${progress}%`
              : dirty
                ? "Є незбережені зміни"
                : "Усе збережено"}{" "}
            · ⌘/Ctrl+S
          </span>
          <button type="button" className="admin-btn" disabled={saving || !dirty} onClick={save}>
            {saving ? "Збереження…" : "Зберегти"}
          </button>
        </div>
        {saving ? (
          <div
            className="admin-save-progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
          >
            <span style={{ width: `${progress}%` }} />
          </div>
        ) : null}
      </div>
    </>
  );
}
