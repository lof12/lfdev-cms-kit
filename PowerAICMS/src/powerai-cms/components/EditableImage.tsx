"use client";

import { useEffect, useRef, useState } from "react";
import { Check, FolderOpen, ImagePlus, Move, X, ZoomIn } from "lucide-react";
import { useEditor } from "./EditorProvider";

export interface EditableImageProps {
  /** Scope Supabase dans `cms_content` (ex: "home", "about") */
  scope: string;
  /** Chemin pointé vers l'URL de l'image dans le JSONB (ex: "hero.image") */
  path: string;
  src: string;
  alt: string;
  altPath?: string;
  className?: string;
  label?: string;
  position?: string;
  positionPath?: string;
  zoom?: number;
  zoomPath?: string;
}

function parsePosition(pos?: string): { x: number; y: number } {
  if (!pos) return { x: 50, y: 50 };
  const match = pos.match(/(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%/);
  if (!match) return { x: 50, y: 50 };
  return { x: Number(match[1]), y: Number(match[2]) };
}

export function EditableImage({
  scope,
  path,
  src,
  alt,
  altPath,
  className = "",
  label,
  position,
  positionPath,
  zoom,
  zoomPath,
}: EditableImageProps) {
  const {
    isEditMode,
    dirtyFields,
    publishedOverlay,
    resetVersion,
    updateField,
  } = useEditor();
  const [previewSrc, setPreviewSrc] = useState(src);
  const [uploading, setUploading] = useState(false);
  const [repositioning, setRepositioning] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [altOpen, setAltOpen] = useState(false);
  const [altText, setAltText] = useState(alt);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const effectiveAltPath = altPath || `${path}Alt`;
  const [mediaFiles, setMediaFiles] = useState<
    Array<{ name: string; url: string }>
  >([]);
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [coords, setCoords] = useState(() => parsePosition(position));
  const [scale, setScale] = useState(() =>
    typeof zoom === "number" && zoom >= 1 ? zoom : 1
  );
  const dragRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const objectPosition = `${coords.x}% ${coords.y}%`;
  const effectivePositionPath = positionPath || `${path}Position`;
  const effectiveZoomPath = zoomPath || `${path}Zoom`;

  const draftSrc =
    dirtyFields[`${scope}::${path}`]?.value ??
    publishedOverlay[`${scope}::${path}`]?.value;
  const draftPos =
    dirtyFields[`${scope}::${effectivePositionPath}`]?.value ??
    publishedOverlay[`${scope}::${effectivePositionPath}`]?.value;
  const draftZoom =
    dirtyFields[`${scope}::${effectiveZoomPath}`]?.value ??
    publishedOverlay[`${scope}::${effectiveZoomPath}`]?.value;
  const draftAlt =
    dirtyFields[`${scope}::${effectiveAltPath}`]?.value ??
    publishedOverlay[`${scope}::${effectiveAltPath}`]?.value;

  useEffect(() => {
    setPreviewSrc(typeof draftSrc === "string" && draftSrc ? draftSrc : src);
    setCoords(
      parsePosition(typeof draftPos === "string" ? draftPos : position)
    );
    const resolvedZoom = typeof draftZoom === "number" ? draftZoom : zoom;
    setScale(
      typeof resolvedZoom === "number" && resolvedZoom >= 1 ? resolvedZoom : 1
    );
    setAltText(typeof draftAlt === "string" ? draftAlt : alt);
    setUploadError(null);
  }, [
    src,
    position,
    zoom,
    alt,
    draftSrc,
    draftPos,
    draftZoom,
    draftAlt,
    resetVersion,
  ]);

  const effectiveSrc =
    typeof draftSrc === "string" && draftSrc ? draftSrc : previewSrc;

  const imgStyle: React.CSSProperties = {
    objectPosition,
    transform: scale > 1 ? `scale(${scale})` : undefined,
    transformOrigin: objectPosition,
  };

  const effectiveAlt =
    typeof draftAlt === "string" && draftAlt.trim() ? draftAlt : altText;

  if (!isEditMode) {
    return (
      <div className="overflow-hidden">
        <img
          src={effectiveSrc}
          alt={effectiveAlt}
          className={className}
          style={imgStyle}
        />
      </div>
    );
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    if (!picked) return;

    // Prévisualisation instantanée avant même la fin de l'upload Supabase Storage
    const localBlobUrl = URL.createObjectURL(picked);
    setPreviewSrc(localBlobUrl);
    setUploading(true);
    setUploadError(null);

    try {
      const formData = new FormData();
      formData.append("file", picked);
      const res = await fetch("/api/powerai-cms/upload", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setPreviewSrc(typeof draftSrc === "string" && draftSrc ? draftSrc : src);
        setUploadError(data.error || "Erreur lors de l'envoi de l'image.");
        return;
      }
      setPreviewSrc(data.url);
      updateField(scope, path, data.url);
    } catch {
      setPreviewSrc(typeof draftSrc === "string" && draftSrc ? draftSrc : src);
      setUploadError("Impossible de contacter le serveur pour l'upload.");
    } finally {
      URL.revokeObjectURL(localBlobUrl);
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function openLibrary() {
    setLibraryOpen(true);
    setLoadingMedia(true);
    setUploadError(null);
    try {
      const res = await fetch("/api/powerai-cms/media");
      const data = (await res.json()) as {
        files?: Array<{ name: string; url: string }>;
        error?: string;
      };
      if (res.ok && Array.isArray(data.files)) {
        setMediaFiles(data.files);
      } else {
        setUploadError(data.error || "Impossible de charger la bibliothèque.");
      }
    } catch {
      setUploadError("Impossible de charger la bibliothèque médias.");
    } finally {
      setLoadingMedia(false);
    }
  }

  function handlePointerDown(e: React.PointerEvent<HTMLImageElement>) {
    if (!repositioning) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: coords.x,
      originY: coords.y,
    };
  }

  function handlePointerMove(e: React.PointerEvent<HTMLImageElement>) {
    if (!repositioning || !dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    const nextX = Math.max(
      0,
      Math.min(100, Math.round(dragRef.current.originX - dx * 0.35))
    );
    const nextY = Math.max(
      0,
      Math.min(100, Math.round(dragRef.current.originY - dy * 0.35))
    );
    setCoords({ x: nextX, y: nextY });
  }

  function handlePointerUp() {
    if (!repositioning || !dragRef.current) return;
    dragRef.current = null;
    updateField(scope, effectivePositionPath, `${coords.x}% ${coords.y}%`);
  }

  return (
    <div className="group relative inline-block w-full overflow-hidden">
      <img
        src={effectiveSrc}
        alt={effectiveAlt}
        draggable={false}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        style={imgStyle}
        className={`${className} select-none ${
          repositioning
            ? "cursor-grab ring-2 ring-[#2ca5da] active:cursor-grabbing"
            : ""
        }`}
      />
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        onChange={handleFileChange}
        className="hidden"
      />

      <div
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        className="absolute right-2 top-2 flex flex-wrap items-center justify-end gap-1.5"
      >
        {repositioning ? (
          <button
            type="button"
            onClick={() => {
              updateField(
                scope,
                effectivePositionPath,
                `${coords.x}% ${coords.y}%`
              );
              updateField(scope, effectiveZoomPath, scale);
              setRepositioning(false);
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-md transition hover:bg-emerald-700"
          >
            <Check className="h-3.5 w-3.5" />
            OK
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setAltOpen((v) => !v)}
              title="Texte alternatif SEO de l'image"
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#071230]/85 px-2.5 py-1.5 text-xs font-bold text-white opacity-90 shadow-md transition hover:bg-[#071230] group-hover:opacity-100"
            >
              Alt
            </button>
            <button
              type="button"
              onClick={() => setRepositioning(true)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#071230]/85 px-2.5 py-1.5 text-xs font-bold text-white opacity-90 shadow-md transition hover:bg-[#071230] group-hover:opacity-100"
            >
              <Move className="h-3.5 w-3.5" />
              Repositionner
            </button>
            <button
              type="button"
              onClick={openLibrary}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#071230]/85 px-2.5 py-1.5 text-xs font-bold text-white opacity-90 shadow-md transition hover:bg-[#071230] group-hover:opacity-100"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Bibliothèque
            </button>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={uploading}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#062462]/90 px-3 py-1.5 text-xs font-bold text-white opacity-90 shadow-md transition hover:bg-[#062462] group-hover:opacity-100"
            >
              <ImagePlus className="h-3.5 w-3.5" />
              {uploading ? "Upload..." : label || "Changer l'image"}
            </button>
          </>
        )}
      </div>

      {uploadError && (
        <div
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          className="absolute inset-x-2 bottom-2 z-40 flex items-center justify-between gap-2 rounded-lg border border-red-400/50 bg-red-950/90 px-3 py-1.5 text-[11px] font-semibold text-red-100 shadow-lg"
        >
          <span>{uploadError}</span>
          <button
            type="button"
            onClick={() => setUploadError(null)}
            className="cursor-pointer rounded p-0.5 text-red-200 hover:text-white"
            aria-label="Fermer"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {altOpen && (
        <div
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          className="absolute inset-x-2 top-12 z-40 rounded-xl border border-slate-700 bg-[#071230] p-2.5 text-white shadow-xl"
        >
          <div className="mb-1 flex items-center justify-between">
            <label className="text-[10px] font-bold uppercase tracking-wider text-[#2ca5da]">
              Texte alternatif SEO ({altText.length}/125)
            </label>
            <button
              type="button"
              onClick={() => setAltOpen(false)}
              className="cursor-pointer rounded p-0.5 text-slate-400 hover:text-white"
              aria-label="Fermer"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          <input
            type="text"
            maxLength={125}
            value={altText}
            onChange={(e) => {
              const next = e.target.value;
              setAltText(next);
              updateField(scope, effectiveAltPath, next);
            }}
            placeholder="Décrivez brièvement l'image..."
            className="w-full rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#2ca5da]"
          />
        </div>
      )}

      {repositioning && (
        <div className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-2 rounded-lg bg-[#071230]/90 px-3 py-1.5 text-[11px] font-semibold text-white">
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <ZoomIn className="h-3.5 w-3.5 text-[#2ca5da]" />
            Zoom {Math.round(scale * 100)}%
          </span>
          <input
            type="range"
            min={1}
            max={2.5}
            step={0.05}
            value={scale}
            onChange={(e) => {
              const next = Number(e.target.value);
              setScale(next);
              updateField(scope, effectiveZoomPath, next);
            }}
            className="w-full max-w-[140px] accent-[#2ca5da]"
          />
          <span className="whitespace-nowrap text-slate-300">
            {coords.x}% / {coords.y}%
          </span>
        </div>
      )}

      {libraryOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-5xl rounded-2xl bg-white p-6 text-[#071230] shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-heading text-base font-extrabold text-[#062462]">
                Bibliothèque médias (Supabase Storage · cms-media)
              </h3>
              <button
                type="button"
                onClick={() => setLibraryOpen(false)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Fermer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {loadingMedia ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Chargement des images...
              </p>
            ) : uploadError ? (
              <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-center text-xs font-semibold text-red-700">
                {uploadError}
              </p>
            ) : mediaFiles.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Aucune image dans la bibliothèque Supabase Storage.
              </p>
            ) : (
              <div className="grid max-h-[34rem] grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3 md:grid-cols-5">
                {mediaFiles.map((item) => (
                  <button
                    key={item.url}
                    type="button"
                    onClick={() => {
                      setPreviewSrc(item.url);
                      updateField(scope, path, item.url);
                      setLibraryOpen(false);
                    }}
                    className="group/item cursor-pointer overflow-hidden rounded-xl border border-slate-200 bg-slate-50 text-left transition hover:border-[#2ca5da]"
                  >
                    <img
                      src={item.url}
                      alt={item.name}
                      className="h-28 w-full object-cover"
                    />
                    <span className="block truncate px-2 py-1.5 text-[11px] font-medium text-slate-600">
                      {item.name}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
