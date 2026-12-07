"use client";

import { useRef, useState } from "react";
import { AdminMediaPicker } from "@/components/admin/AdminMediaPicker";
import { AdminMediaPreview } from "@/components/admin/AdminMediaPreview";
import { useSetMediaVersion } from "@/components/MediaVersionProvider";

async function uploadMediaFile(
  file: File,
): Promise<{ url: string; mediaVersion?: string } | null> {
  const form = new FormData();
  form.set("file", file);
  const response = await fetch("/api/admin/media", { method: "POST", body: form });
  const json = (await response.json()) as {
    ok?: boolean;
    item?: { url: string };
    mediaVersion?: string;
  };
  if (!response.ok || !json.item?.url) return null;
  return { url: json.item.url, mediaVersion: json.mediaVersion };
}

type Props = {
  label: string;
  value: string;
  onChange: (next: string) => void;
  hint?: string;
};

export function AdminMediaField({ label, value, onChange, hint }: Props) {
  const setMediaVersion = useSetMediaVersion();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function applyFile(file: File | null | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const uploaded = await uploadMediaFile(file);
      if (!uploaded) {
        setError("Файл не збережено. Спробуйте ще раз.");
        return;
      }
      if (uploaded.mediaVersion) setMediaVersion(uploaded.mediaVersion);
      onChange(uploaded.url);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="admin-vis-field admin-vis-media-field">
      <span className="admin-vis-label">{label}</span>
      {hint ? <p className="admin-muted" style={{ margin: "0 0 8px" }}>{hint}</p> : null}
      <div className="admin-vis-media">
        <div
          className={`admin-vis-media-preview${dragOver ? " is-drop" : ""}`}
          onDragEnter={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragOver={(e) => e.preventDefault()}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            void applyFile(e.dataTransfer.files?.[0]);
          }}
        >
          <AdminMediaPreview value={value} />
          {dragOver ? <span className="admin-vis-media-drop-hint">Відпустіть файл</span> : null}
        </div>
        <div className="admin-vis-media-actions">
          <button type="button" className="admin-btn" disabled={busy} onClick={() => setPickerOpen(true)}>
            Бібліотека
          </button>
          <button
            type="button"
            className="admin-btn admin-btn-secondary"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            {busy ? "Upload…" : "Upload"}
          </button>
          {value ? (
            <button type="button" className="admin-btn admin-btn-secondary" onClick={() => onChange("")}>
              Очистити
            </button>
          ) : null}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/*,video/mp4,video/webm"
          hidden
          onChange={(e) => void applyFile(e.target.files?.[0])}
        />
      </div>
      {error ? <p className="admin-muted">{error}</p> : null}
      <AdminMediaPicker
        open={pickerOpen}
        title={`Медіа · ${label}`}
        onClose={() => setPickerOpen(false)}
        onSelect={(url) => onChange(url)}
      />
    </div>
  );
}
