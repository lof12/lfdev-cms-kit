"use client";

import { useState, useRef } from "react";
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  ImagePlus,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { useEditor } from "./EditorProvider";
import { CmsModalPortal } from "./useCmsTheme";

export interface NavLinkItem {
  label: string;
  href: string;
}

export interface ChromeSiteData {
  name: string;
  headerSubtitle: string;
  logoHeader: string;
  logoFooter: string;
  logoAlt: string;
  phone: string;
  phoneHref: string;
  email: string;
  address: string;
  hours: string;
  footerText: string;
  copyrightText: string;
}

export interface ChromeNavData {
  headerLinks: NavLinkItem[];
  ctaLabel?: string;
  ctaHref?: string;
  accountLabel?: string;
  footerNavTitle: string;
  footerContactTitle: string;
  footerLinks: NavLinkItem[];
}

export interface ChromeEditorConfig {
  header?: {
    showLogo?: boolean;
    showName?: boolean;
    showSubtitle?: boolean;
    showPhone?: boolean;
    showCta?: boolean;
    showAccountButton?: boolean;
    showLinks?: boolean;
  };
  footer?: {
    showLogo?: boolean;
    showDescription?: boolean;
    showNavTitle?: boolean;
    showContactTitle?: boolean;
    showPhone?: boolean;
    showEmail?: boolean;
    showAddress?: boolean;
    showHours?: boolean;
    showCopyright?: boolean;
    showLinks?: boolean;
  };
}

interface ChromeEditorModalProps {
  mode: "header" | "footer";
  initialSite: ChromeSiteData;
  initialNav: ChromeNavData;
  chromeConfig?: ChromeEditorConfig;
  siteScope?: string;
  navScope?: string;
  onClose: () => void;
}

function isValidNavHref(href: string): boolean {
  const trimmed = href.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") || trimmed.startsWith("#")) return true;
  if (trimmed.startsWith("https://")) return true;
  if (trimmed.startsWith("tel:") || trimmed.startsWith("mailto:")) return true;
  return false;
}

export function ChromeEditorModal({
  mode,
  initialSite,
  initialNav,
  chromeConfig,
  siteScope = "siteSettings",
  navScope = "navigation",
  onClose,
}: ChromeEditorModalProps) {
  const hc = {
    showLogo: chromeConfig?.header?.showLogo ?? true,
    showName: chromeConfig?.header?.showName ?? true,
    showSubtitle: chromeConfig?.header?.showSubtitle ?? true,
    showPhone: chromeConfig?.header?.showPhone ?? true,
    showCta: chromeConfig?.header?.showCta ?? false,
    showAccountButton: chromeConfig?.header?.showAccountButton ?? false,
    showLinks: chromeConfig?.header?.showLinks ?? true,
  };
  const fc = {
    showLogo: chromeConfig?.footer?.showLogo ?? true,
    showDescription: chromeConfig?.footer?.showDescription ?? true,
    showNavTitle: chromeConfig?.footer?.showNavTitle ?? true,
    showContactTitle: chromeConfig?.footer?.showContactTitle ?? true,
    showPhone: chromeConfig?.footer?.showPhone ?? true,
    showEmail: chromeConfig?.footer?.showEmail ?? true,
    showAddress: chromeConfig?.footer?.showAddress ?? true,
    showHours: chromeConfig?.footer?.showHours ?? true,
    showCopyright: chromeConfig?.footer?.showCopyright ?? true,
    showLinks: chromeConfig?.footer?.showLinks ?? true,
  };
  const { dirtyFields, publishedOverlay, updateField } = useEditor();

  function readDraft<T>(scope: string, path: string, fallback: T): T {
    const key = `${scope}::${path}`;
    const entry = dirtyFields[key] ?? publishedOverlay[key];
    return entry !== undefined ? (entry.value as T) : fallback;
  }

  const [site, setSite] = useState<ChromeSiteData>(() => ({
    name: readDraft(siteScope, "name", initialSite.name),
    headerSubtitle: readDraft(
      siteScope,
      "headerSubtitle",
      initialSite.headerSubtitle
    ),
    logoHeader: readDraft(siteScope, "logoHeader", initialSite.logoHeader),
    logoFooter: readDraft(siteScope, "logoFooter", initialSite.logoFooter),
    logoAlt: readDraft(siteScope, "logoAlt", initialSite.logoAlt),
    phone: readDraft(siteScope, "phone", initialSite.phone),
    phoneHref: readDraft(siteScope, "phoneHref", initialSite.phoneHref),
    email: readDraft(siteScope, "email", initialSite.email),
    address: readDraft(siteScope, "address", initialSite.address),
    hours: readDraft(siteScope, "hours", initialSite.hours),
    footerText: readDraft(siteScope, "footerText", initialSite.footerText),
    copyrightText: readDraft(
      siteScope,
      "copyrightText",
      initialSite.copyrightText
    ),
  }));

  const [nav, setNav] = useState<ChromeNavData>(() => ({
    headerLinks: readDraft(navScope, "headerLinks", initialNav.headerLinks),
    footerNavTitle: readDraft(
      navScope,
      "footerNavTitle",
      initialNav.footerNavTitle
    ),
    footerContactTitle: readDraft(
      navScope,
      "footerContactTitle",
      initialNav.footerContactTitle
    ),
    footerLinks: readDraft(navScope, "footerLinks", initialNav.footerLinks),
  }));

  const [linkKeys, setLinkKeys] = useState<
    Record<"headerLinks" | "footerLinks", string[]>
  >(() => ({
    headerLinks: nav.headerLinks.map((_, i) => `h-${i}`),
    footerLinks: nav.footerLinks.map((_, i) => `f-${i}`),
  }));
  const nextKeyRef = useRef(nav.headerLinks.length + nav.footerLinks.length);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isHeader = mode === "header";
  const linksKey = isHeader ? "headerLinks" : "footerLinks";
  const links = nav[linksKey];

  function moveLink(index: number, direction: -1 | 1) {
    reorderLink(index, index + direction);
  }

  function reorderLink(fromIndex: number, toIndex: number) {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= links.length ||
      toIndex >= links.length
    ) {
      return;
    }
    const next = [...links];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    setNav((prev) => ({ ...prev, [linksKey]: next }));
    setLinkKeys((prev) => {
      const nextK = [...prev[linksKey]];
      const [movedK] = nextK.splice(fromIndex, 1);
      nextK.splice(toIndex, 0, movedK);
      return { ...prev, [linksKey]: nextK };
    });
  }

  function updateLink(index: number, field: "label" | "href", value: string) {
    const next = links.map((l, i) =>
      i === index ? { ...l, [field]: value } : l
    );
    setNav((prev) => ({ ...prev, [linksKey]: next }));
  }

  function addLink() {
    const id = `link-${nextKeyRef.current++}`;
    setNav((prev) => ({
      ...prev,
      [linksKey]: [...prev[linksKey], { label: "Nouveau lien", href: "/" }],
    }));
    setLinkKeys((prev) => ({
      ...prev,
      [linksKey]: [...prev[linksKey], id],
    }));
  }

  function removeLink(index: number) {
    const target = links[index];
    if (target && target.href === "/") {
      setError(
        "Le lien vers la page d'accueil (/) est critique et ne peut pas être supprimé."
      );
      return;
    }
    setError(null);
    setNav((prev) => ({
      ...prev,
      [linksKey]: prev[linksKey].filter((_, i) => i !== index),
    }));
    setLinkKeys((prev) => ({
      ...prev,
      [linksKey]: prev[linksKey].filter((_, i) => i !== index),
    }));
  }

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    if (!picked) return;
    setUploading(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append("file", picked);
      const res = await fetch("/api/powerai-cms/upload", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setError(data.error || "Erreur lors de l'upload du logo.");
        return;
      }
      setSite((prev) => ({
        ...prev,
        [isHeader ? "logoHeader" : "logoFooter"]: data.url!,
      }));
    } catch {
      setError("Impossible d'uploader l'image.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function handleSave() {
    for (const link of links) {
      if (!link.label.trim()) {
        setError("Chaque lien doit avoir un libellé.");
        return;
      }
      if (!isValidNavHref(link.href)) {
        setError(
          `Lien invalide : "${link.href}". Utilisez un chemin (/page), une ancre (#section), https://, tel: ou mailto:.`
        );
        return;
      }
    }
    const cleanPhoneHref = (site.phoneHref || site.phone).replace(
      /[^\d+]/g,
      ""
    );
    if (!cleanPhoneHref) {
      setError("Le numéro de téléphone doit contenir des chiffres.");
      return;
    }

    setError(null);
    const changes: Array<{
      scope: string;
      path: string;
      value: unknown;
      initial: unknown;
    }> = isHeader
      ? [
          {
            scope: siteScope,
            path: "logoHeader",
            value: site.logoHeader,
            initial: initialSite.logoHeader,
          },
          {
            scope: siteScope,
            path: "logoAlt",
            value: site.logoAlt,
            initial: initialSite.logoAlt,
          },
          {
            scope: siteScope,
            path: "name",
            value: site.name,
            initial: initialSite.name,
          },
          {
            scope: siteScope,
            path: "headerSubtitle",
            value: site.headerSubtitle,
            initial: initialSite.headerSubtitle,
          },
          {
            scope: siteScope,
            path: "phone",
            value: site.phone,
            initial: initialSite.phone,
          },
          {
            scope: siteScope,
            path: "phoneHref",
            value: cleanPhoneHref,
            initial: initialSite.phoneHref,
          },
          {
            scope: navScope,
            path: "ctaLabel",
            value: nav.ctaLabel ?? "",
            initial: initialNav.ctaLabel ?? "",
          },
          {
            scope: navScope,
            path: "ctaHref",
            value: nav.ctaHref ?? "",
            initial: initialNav.ctaHref ?? "",
          },
          {
            scope: navScope,
            path: "accountLabel",
            value: nav.accountLabel ?? "",
            initial: initialNav.accountLabel ?? "",
          },
          {
            scope: navScope,
            path: "headerLinks",
            value: nav.headerLinks,
            initial: initialNav.headerLinks,
          },
        ]
      : [
          {
            scope: siteScope,
            path: "logoFooter",
            value: site.logoFooter,
            initial: initialSite.logoFooter,
          },
          {
            scope: siteScope,
            path: "name",
            value: site.name,
            initial: initialSite.name,
          },
          {
            scope: siteScope,
            path: "footerText",
            value: site.footerText,
            initial: initialSite.footerText,
          },
          {
            scope: siteScope,
            path: "phone",
            value: site.phone,
            initial: initialSite.phone,
          },
          {
            scope: siteScope,
            path: "phoneHref",
            value: cleanPhoneHref,
            initial: initialSite.phoneHref,
          },
          {
            scope: siteScope,
            path: "hours",
            value: site.hours,
            initial: initialSite.hours,
          },
          {
            scope: siteScope,
            path: "address",
            value: site.address,
            initial: initialSite.address,
          },
          {
            scope: siteScope,
            path: "email",
            value: site.email,
            initial: initialSite.email,
          },
          {
            scope: siteScope,
            path: "copyrightText",
            value: site.copyrightText,
            initial: initialSite.copyrightText,
          },
          {
            scope: navScope,
            path: "footerNavTitle",
            value: nav.footerNavTitle,
            initial: initialNav.footerNavTitle,
          },
          {
            scope: navScope,
            path: "footerContactTitle",
            value: nav.footerContactTitle,
            initial: initialNav.footerContactTitle,
          },
          {
            scope: navScope,
            path: "footerLinks",
            value: nav.footerLinks,
            initial: initialNav.footerLinks,
          },
        ];

    for (const ch of changes) {
      const currentDraft = readDraft(ch.scope, ch.path, ch.initial);
      if (JSON.stringify(ch.value) !== JSON.stringify(currentDraft)) {
        updateField(ch.scope, ch.path, ch.value);
      }
    }
    onClose();
  }

  return (
    <CmsModalPortal onBackdropClick={onClose}>
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-[#071230] shadow-2xl"
        style={{ maxHeight: "90vh" }}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="font-heading text-lg font-extrabold text-[#062462]">
            {isHeader
              ? "Modifier le Header (En-tête)"
              : "Modifier le Footer (Pied de page)"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Fermer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5 text-sm">
          {/* Logo */}
          {(isHeader ? hc.showLogo : fc.showLogo) && (
          <div className="rounded-xl border border-slate-200 bg-[#f4f6f9] p-4">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
              Logo {isHeader ? "En-tête" : "Pied de page"}
            </label>
            <div className="mt-2 flex flex-wrap items-center gap-4">
              <div
                className={`flex h-14 w-28 items-center justify-center rounded-lg border border-slate-200 p-2 ${
                  isHeader ? "bg-white" : "bg-[#071230]"
                }`}
              >
                <img
                  src={isHeader ? site.logoHeader : site.logoFooter}
                  alt={site.logoAlt}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                onChange={handleLogoUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#062462] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#071230] disabled:opacity-60"
              >
                <ImagePlus className="h-4 w-4" />
                {uploading ? "Upload..." : "Changer le logo"}
              </button>
            </div>
          </div>
          )}

          {/* Bouton / Coordonnées */}
          {isHeader ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {hc.showName && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600">
                    Nom affiché
                  </label>
                  <input
                    value={site.name}
                    onChange={(e) => setSite({ ...site, name: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}
              {hc.showSubtitle && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600">
                    Sous-titre
                  </label>
                  <input
                    value={site.headerSubtitle}
                    onChange={(e) =>
                      setSite({ ...site, headerSubtitle: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}
              {hc.showPhone && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Texte bouton appel
                    </label>
                    <input
                      value={site.phone}
                      onChange={(e) => setSite({ ...site, phone: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Numéro tel: (sans espaces)
                    </label>
                    <input
                      value={site.phoneHref}
                      onChange={(e) =>
                        setSite({ ...site, phoneHref: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </>
              )}
              {hc.showCta && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Texte bouton principal (CTA)
                    </label>
                    <input
                      value={nav.ctaLabel ?? ""}
                      onChange={(e) =>
                        setNav({ ...nav, ctaLabel: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Lien bouton principal
                    </label>
                    <input
                      value={nav.ctaHref ?? ""}
                      onChange={(e) =>
                        setNav({ ...nav, ctaHref: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </>
              )}
              {hc.showAccountButton && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600">
                    Texte bouton compte / connexion
                  </label>
                  <input
                    value={nav.accountLabel ?? "Mon compte"}
                    onChange={(e) =>
                      setNav({ ...nav, accountLabel: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {fc.showDescription && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600">
                    Texte de présentation
                  </label>
                  <textarea
                    rows={2}
                    value={site.footerText}
                    onChange={(e) =>
                      setSite({ ...site, footerText: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}
              {fc.showNavTitle && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600">
                    Titre colonne Navigation
                  </label>
                  <input
                    value={nav.footerNavTitle}
                    onChange={(e) =>
                      setNav({ ...nav, footerNavTitle: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}
              {fc.showContactTitle && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600">
                    Titre colonne Contact
                  </label>
                  <input
                    value={nav.footerContactTitle}
                    onChange={(e) =>
                      setNav({ ...nav, footerContactTitle: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}
              {fc.showPhone && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600">
                    Téléphone
                  </label>
                  <input
                    value={site.phone}
                    onChange={(e) => setSite({ ...site, phone: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}
              {fc.showEmail && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600">
                    Email
                  </label>
                  <input
                    value={site.email}
                    onChange={(e) => setSite({ ...site, email: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}
              {fc.showHours && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600">
                    Horaires
                  </label>
                  <input
                    value={site.hours}
                    onChange={(e) => setSite({ ...site, hours: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}
              {fc.showAddress && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600">
                    Zone / Adresse
                  </label>
                  <input
                    value={site.address}
                    onChange={(e) =>
                      setSite({ ...site, address: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}
              {fc.showCopyright && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600">
                    Copyright
                  </label>
                  <input
                    value={site.copyrightText}
                    onChange={(e) =>
                      setSite({ ...site, copyrightText: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}
            </div>
          )}

          {/* Liens et ordre */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Liens &amp; ordre
              </label>
              <button
                type="button"
                onClick={addLink}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#2ca5da]/15 px-2.5 py-1 text-xs font-bold text-[#062462] hover:bg-[#2ca5da]/25"
              >
                <Plus className="h-3.5 w-3.5" />
                Ajouter un lien
              </button>
            </div>
            <div className="space-y-2">
              {links.map((link, idx) => {
                const isDragging = dragIndex === idx;
                const isDragOver = dragOverIndex === idx && dragIndex !== idx;
                return (
                  <div
                    key={linkKeys[linksKey][idx] ?? idx}
                    draggable
                    onDragStart={(e) => {
                      setDragIndex(idx);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", String(idx));
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      if (dragOverIndex !== idx) setDragOverIndex(idx);
                    }}
                    onDragLeave={() => {
                      if (dragOverIndex === idx) setDragOverIndex(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const raw = e.dataTransfer.getData("text/plain");
                      const from =
                        dragIndex !== null ? dragIndex : Number(raw);
                      if (!Number.isNaN(from)) {
                        reorderLink(from, idx);
                      }
                      setDragIndex(null);
                      setDragOverIndex(null);
                    }}
                    onDragEnd={() => {
                      setDragIndex(null);
                      setDragOverIndex(null);
                    }}
                    className={`flex items-center gap-2 rounded-lg border p-2 transition ${
                      isDragOver
                        ? "border-[#2ca5da] bg-[#2ca5da]/10"
                        : "border-slate-200 bg-slate-50"
                    } ${isDragging ? "opacity-50" : "opacity-100"}`}
                  >
                    <span
                      className="cursor-grab text-slate-400 hover:text-slate-600 active:cursor-grabbing"
                      title="Glisser pour réordonner"
                    >
                      <GripVertical className="h-4 w-4 shrink-0" />
                    </span>
                    <input
                      value={link.label}
                      onChange={(e) => updateLink(idx, "label", e.target.value)}
                      placeholder="Libellé"
                      className="w-1/2 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      value={link.href}
                      onChange={(e) => updateLink(idx, "href", e.target.value)}
                      placeholder="/url"
                      className="w-1/2 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => moveLink(idx, -1)}
                      disabled={idx === 0}
                      className="cursor-pointer rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                      title="Monter"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveLink(idx, 1)}
                      disabled={idx === links.length - 1}
                      className="cursor-pointer rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                      title="Descendre"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeLink(idx)}
                      className="cursor-pointer rounded p-1 text-red-500 hover:bg-red-50"
                      title="Supprimer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {error && (
          <div className="border-t border-red-200 bg-red-50 px-6 py-2.5 text-xs font-semibold text-red-700">
            {error}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <p className="text-[11px] text-slate-500">
            Ajouté au brouillon — cliquez sur « Publier » pour mettre en ligne.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#2ca5da] px-4 py-2 text-xs font-bold text-white hover:bg-[#2390c0]"
            >
              <Save className="h-3.5 w-3.5" />
              Enregistrer
            </button>
          </div>
        </div>
      </div>
    </CmsModalPortal>
  );
}
