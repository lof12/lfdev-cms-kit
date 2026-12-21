"use client";

import { useState } from "react";
import { Search, X } from "lucide-react";
import { useEditor } from "./EditorProvider";
import { CmsModalPortal } from "./useCmsTheme";

export interface SeoPageEntry {
  scope: string;
  label: string;
  url: string;
  seoTitle: string;
  seoDescription: string;
}

interface SeoEditorModalProps {
  pages: SeoPageEntry[];
  onClose: () => void;
}

export function SeoEditorModal({ pages, onClose }: SeoEditorModalProps) {
  const { dirtyFields, publishedOverlay, updateField } = useEditor();
  const [selectedScope, setSelectedScope] = useState(pages[0]?.scope ?? "");

  const [entries, setEntries] = useState<SeoPageEntry[]>(() =>
    pages.map((p) => {
      const getDraft = (field: string) => {
        const key = `${p.scope}::${field}`;
        return dirtyFields[key]?.value ?? publishedOverlay[key]?.value;
      };
      const dt = getDraft("seoTitle");
      const dd = getDraft("seoDescription");
      return {
        ...p,
        seoTitle: typeof dt === "string" ? dt : p.seoTitle,
        seoDescription: typeof dd === "string" ? dd : p.seoDescription,
      };
    })
  );

  const active = entries.find((e) => e.scope === selectedScope) ?? entries[0];

  function updateSeo(field: "seoTitle" | "seoDescription", value: string) {
    if (!active) return;
    setEntries((prev) =>
      prev.map((e) => (e.scope === active.scope ? { ...e, [field]: value } : e))
    );
    updateField(active.scope, field, value);
  }

  return (
    <CmsModalPortal onBackdropClick={onClose}>
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-[#071230] shadow-2xl"
        style={{ maxHeight: "90vh" }}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <Search className="h-5 w-5 text-[#2ca5da]" />
            <h2 className="font-heading text-lg font-extrabold text-[#062462]">
              SEO des pages (Google)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Fermer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5 border-b border-slate-200 bg-slate-50 px-6 py-2.5">
          {entries.map((entry) => (
            <button
              key={entry.scope}
              type="button"
              onClick={() => setSelectedScope(entry.scope)}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                entry.scope === active?.scope
                  ? "bg-[#062462] text-white"
                  : "text-slate-600 hover:bg-slate-200"
              }`}
            >
              {entry.label}
            </button>
          ))}
        </div>

        {active && (
          <div className="space-y-4 overflow-y-auto px-6 py-5">
            <p className="text-xs text-slate-500">
              Page concernée :{" "}
              <span className="font-mono font-semibold text-[#135476]">
                {active.url}
              </span>
            </p>

            <div>
              <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-600">
                <label htmlFor="seo-title-input">Titre SEO (Google)</label>
                <span
                  className={
                    active.seoTitle.length > 60
                      ? "text-amber-600"
                      : "text-emerald-600"
                  }
                >
                  {active.seoTitle.length} / 60 car.
                </span>
              </div>
              <input
                id="seo-title-input"
                type="text"
                maxLength={80}
                value={active.seoTitle}
                onChange={(e) => updateSeo("seoTitle", e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-[#2ca5da]"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-600">
                <label htmlFor="seo-desc-input">Méta-description</label>
                <span
                  className={
                    active.seoDescription.length > 160
                      ? "text-amber-600"
                      : "text-emerald-600"
                  }
                >
                  {active.seoDescription.length} / 160 car.
                </span>
              </div>
              <textarea
                id="seo-desc-input"
                rows={3}
                maxLength={220}
                value={active.seoDescription}
                onChange={(e) => updateSeo("seoDescription", e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-[#2ca5da]"
              />
            </div>

            {/* Aperçu Google */}
            <div className="rounded-xl border border-slate-200 bg-[#f4f6f9] p-4">
              <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Aperçu Google
              </span>
              <p className="truncate text-base font-semibold text-[#1a0dab]">
                {active.seoTitle || "Titre de la page"}
              </p>
              <p className="mt-0.5 text-xs text-slate-600">
                {active.seoDescription || "Description de la page."}
              </p>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <p className="text-[11px] text-slate-500">
            Ajouté au brouillon — cliquez sur « Publier » pour mettre en ligne.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg bg-[#062462] px-4 py-2 text-xs font-bold text-white hover:bg-[#071230]"
          >
            Fermer
          </button>
        </div>
      </div>
    </CmsModalPortal>
  );
}
