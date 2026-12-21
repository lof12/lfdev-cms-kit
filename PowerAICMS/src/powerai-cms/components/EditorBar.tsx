"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  Eye,
  EyeOff,
  FileText,
  Home,
  LayoutDashboard,
  LogOut,
  Newspaper,
  PanelBottom,
  PanelTop,
  RotateCcw,
  Save,
  Search,
  X,
} from "lucide-react";
import { useEditor } from "./EditorProvider";
import {
  ChromeEditorModal,
  type ChromeNavData,
  type ChromeSiteData,
} from "./ChromeEditorModal";
import { SeoEditorModal, type SeoPageEntry } from "./SeoEditorModal";
import { BlogEditorModal, type BlogArticleEntry } from "./BlogEditorModal";

export interface DashboardLink {
  href: string;
  label: string;
}

const DEFAULT_LINKS: DashboardLink[] = [{ href: "/", label: "Page d'accueil" }];

export function EditorBar({
  links = DEFAULT_LINKS,
  initialSite,
  initialNav,
  initialSeoPages,
  initialArticles,
  initialCategories,
  blogScope = "articles",
}: {
  links?: DashboardLink[];
  initialSite?: ChromeSiteData;
  initialNav?: ChromeNavData;
  initialSeoPages?: SeoPageEntry[];
  initialArticles?: BlogArticleEntry[];
  initialCategories?: string[];
  blogScope?: string;
}) {
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [modalMode, setModalMode] = useState<
    "header" | "footer" | "seo" | "blog" | null
  >(null);
  const {
    isEditMode,
    previewMode,
    dirtyCount,
    hasUnsavedChanges,
    saving,
    message,
    error,
    saveDraft,
    resetAll,
    publish,
    togglePreview,
    logout,
    clearMessage,
  } = useEditor();

  const showChrome = isEditMode && !previewMode;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!showChrome) {
      document.body.style.paddingLeft = "";
      document.body.style.transition = "";
      return;
    }
    document.body.style.transition = "padding-left 200ms ease";
    document.body.style.paddingLeft = sidebarOpen ? "15rem" : "3.5rem";
    return () => {
      document.body.style.paddingLeft = "";
      document.body.style.transition = "";
    };
  }, [showChrome, sidebarOpen]);

  if (!mounted) return null;

  if (previewMode) {
    return createPortal(
      <div
        className="fixed bottom-4 right-4 z-[9999]"
        style={{ position: "fixed", bottom: "1rem", right: "1rem", zIndex: 9999 }}
      >
        <button
          type="button"
          onClick={togglePreview}
          className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-2xl transition hover:bg-slate-800"
        >
          <EyeOff className="h-4 w-4 text-sky-400" />
          Quitter l&apos;aperçu visiteur
        </button>
      </div>,
      document.body
    );
  }

  if (!isEditMode) return null;

  return createPortal(
    <>
      {/* Menu latéral gauche */}
      <aside
        className={`fixed left-0 top-0 bottom-0 z-[9999] flex h-screen flex-col border-r border-slate-800 bg-slate-950 text-white shadow-2xl transition-all duration-200 ${
          sidebarOpen ? "w-60" : "w-14"
        }`}
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          bottom: 0,
          height: "100vh",
          width: sidebarOpen ? "15rem" : "3.5rem",
          zIndex: 9999,
        }}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-3 py-3.5">
          {sidebarOpen && (
            <div className="flex items-center gap-2">
              <LayoutDashboard className="h-4 w-4 text-sky-400" />
              <span className="text-xs font-extrabold tracking-normal text-white">
                Édition - PowerAICMS
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className="ml-auto flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/10 hover:text-white"
            aria-label={sidebarOpen ? "Réduire le menu" : "Ouvrir le menu"}
          >
            {sidebarOpen ? (
              <ChevronLeft className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-2 py-3">
          {links.map(({ href, label }) => {
            const Icon = href === "/" ? Home : FileText;
            const active =
              href === "/"
                ? pathname === "/"
                : !href.includes("#") && pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                title={label}
                className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition ${
                  active
                    ? "bg-sky-500/20 text-sky-400"
                    : "text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {sidebarOpen && <span className="truncate">{label}</span>}
              </Link>
            );
          })}

          {initialSite && initialNav && (
            <div className="mt-3 space-y-1 border-t border-slate-800 pt-3">
              <button
                type="button"
                onClick={() => setModalMode("header")}
                title="Modifier le Header"
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                <PanelTop className="h-4 w-4 shrink-0 text-amber-400" />
                {sidebarOpen && (
                  <span className="truncate">Modifier le Header</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setModalMode("footer")}
                title="Modifier le Footer"
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                <PanelBottom className="h-4 w-4 shrink-0 text-amber-400" />
                {sidebarOpen && (
                  <span className="truncate">Modifier le Footer</span>
                )}
              </button>
            </div>
          )}

          {initialArticles && initialArticles.length > 0 && (
            <div className="mt-3 space-y-1 border-t border-slate-800 pt-3">
              <button
                type="button"
                onClick={() => setModalMode("blog")}
                title="Gérer le blog"
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                <Newspaper className="h-4 w-4 shrink-0 text-amber-400" />
                {sidebarOpen && (
                  <span className="truncate">Gérer le blog</span>
                )}
              </button>
            </div>
          )}

          {initialSeoPages && initialSeoPages.length > 0 && (
            <div className="mt-3 space-y-1 border-t border-slate-800 pt-3">
              <button
                type="button"
                onClick={() => setModalMode("seo")}
                title="SEO des pages"
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                <Search className="h-4 w-4 shrink-0 text-amber-400" />
                {sidebarOpen && (
                  <span className="truncate">SEO des pages</span>
                )}
              </button>
            </div>
          )}

          <div className="mt-3 space-y-1.5 border-t border-slate-800 pt-3">
            <button
              type="button"
              onClick={publish}
              disabled={dirtyCount === 0 || saving}
              title="Publier instantanément"
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-sky-500 px-3 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-sky-600 disabled:opacity-40"
            >
              <CloudUpload className="h-4 w-4 shrink-0" />
              {sidebarOpen && (
                <span className="truncate">
                  {saving ? "Publication..." : "Publier"}
                </span>
              )}
            </button>
            {sidebarOpen && (
              <p className="px-1 text-[10px] leading-snug text-slate-400">
                Mise en ligne immédiate dans Supabase (aucun rebuild requis).
              </p>
            )}
          </div>
        </nav>

        <div className="border-t border-slate-800 p-2.5 pb-16">
          <button
            type="button"
            onClick={() => setShowLogoutConfirm(true)}
            title="Déconnexion"
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-white/15 px-2.5 py-2 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            {sidebarOpen && <span>Déconnexion</span>}
          </button>
        </div>
      </aside>

      {/* Barre flottante fixe en bas de l'écran + notifications */}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-4 z-[9998] flex flex-col items-center gap-2 px-4 transition-all duration-200"
        style={{
          position: "fixed",
          left: 0,
          right: 0,
          bottom: "1rem",
          zIndex: 9998,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          paddingLeft: sidebarOpen ? "15rem" : "3.5rem",
          pointerEvents: "none",
        }}
      >
        {message && (
          <div className="pointer-events-auto inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-slate-950 px-3.5 py-2 text-xs font-semibold text-emerald-300 shadow-xl">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>{message}</span>
            <button
              type="button"
              onClick={clearMessage}
              className="ml-1 cursor-pointer hover:text-white"
              aria-label="Fermer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {error && (
          <div className="pointer-events-auto rounded-xl border border-red-500/40 bg-slate-950 px-3.5 py-2 text-xs font-semibold text-red-300 shadow-xl">
            {error}
          </div>
        )}

        <div className="pointer-events-auto flex flex-wrap items-center gap-2.5 rounded-2xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-white shadow-2xl">
          <span className="inline-flex items-center gap-2 text-xs font-bold text-sky-400">
            Mode Édition
          </span>

          <span className="rounded-md bg-white/10 px-2 py-0.5 text-xs font-semibold text-slate-200">
            {dirtyCount > 0
              ? `${dirtyCount} modif${dirtyCount > 1 ? "s" : ""}`
              : "0 modif"}
          </span>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={resetAll}
              disabled={dirtyCount === 0 || saving}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/20 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-white/10 disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Annuler
            </button>

            <button
              type="button"
              onClick={saveDraft}
              disabled={!hasUnsavedChanges || saving}
              title="Enregistrer le brouillon localement (Ctrl+S)"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/20 px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/10 disabled:opacity-40"
            >
              <Save className="h-3.5 w-3.5" />
              Brouillon
            </button>

            <button
              type="button"
              onClick={togglePreview}
              title="Voir le rendu exact avec vos modifications"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-sky-400/50 bg-sky-500/15 px-3 py-1.5 text-xs font-bold text-sky-400 transition hover:bg-sky-500/25"
            >
              <Eye className="h-3.5 w-3.5" />
              Aperçu
            </button>

            <button
              type="button"
              onClick={publish}
              disabled={dirtyCount === 0 || saving}
              title="Publier instantanément sur le site"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-sky-600 disabled:opacity-40"
            >
              <CloudUpload className="h-3.5 w-3.5" />
              {saving ? "Publication..." : "Publier"}
            </button>

            <button
              type="button"
              onClick={() => setShowLogoutConfirm(true)}
              title="Déconnexion"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-red-400/35 px-2.5 py-1.5 text-xs font-semibold text-red-300 transition hover:bg-red-500/15 hover:text-red-200"
            >
              <LogOut className="h-3.5 w-3.5" />
              Déconnexion
            </button>
          </div>
        </div>
      </div>

      {(modalMode === "header" || modalMode === "footer") &&
        initialSite &&
        initialNav && (
          <ChromeEditorModal
            mode={modalMode}
            initialSite={initialSite}
            initialNav={initialNav}
            onClose={() => setModalMode(null)}
          />
        )}

      {modalMode === "blog" && initialArticles && (
        <BlogEditorModal
          initialArticles={initialArticles}
          initialCategories={initialCategories}
          blogScope={blogScope}
          onClose={() => setModalMode(null)}
        />
      )}

      {modalMode === "seo" && initialSeoPages && (
        <SeoEditorModal
          pages={initialSeoPages}
          onClose={() => setModalMode(null)}
        />
      )}

      {showLogoutConfirm && (
        <div
          className="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          style={{ position: "fixed", inset: 0, zIndex: 10000 }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="logout-confirm-title"
          onClick={() => setShowLogoutConfirm(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-50 text-red-600">
              <LogOut className="h-5 w-5" />
            </div>
            <h2
              id="logout-confirm-title"
              className="mt-4 text-base font-bold text-slate-900"
            >
              Êtes-vous sûr de vouloir quitter le mode Édition ?
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
              {dirtyCount > 0
                ? `Vous avez ${dirtyCount} modification${dirtyCount > 1 ? "s" : ""} non publiée${dirtyCount > 1 ? "s" : ""}. Pensez à publier avant de vous déconnecter.`
                : "Votre session PowerAICMS sera fermée immédiatement."}
            </p>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(false)}
                className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowLogoutConfirm(false);
                  logout();
                }}
                className="cursor-pointer rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-red-700"
              >
                Déconnexion
              </button>
            </div>
          </div>
        </div>
      )}
    </>,
    document.body
  );
}
