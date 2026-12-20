"use client";

import { useEffect, useRef, useState, type ElementType } from "react";
import { useEditor } from "./EditorProvider";

export interface EditableTextProps {
  /** Scope Supabase dans `cms_content` (ex: "home", "siteSettings", "about") */
  scope: string;
  /** Chemin pointé dans le JSONB du scope (ex: "hero.title") */
  path: string;
  /** Valeur actuelle issue de Supabase */
  value: string;
  /** Balise HTML sémantique verrouillée (h1, h2, p, span, etc.) */
  as?: ElementType;
  /** Classes Tailwind verrouillées */
  className?: string;
  /** Libellé clair affiché au survol / focus en mode édition */
  label?: string;
  /** Longueur maximale autorisée */
  maxLength?: number;
  /** Empêche de laisser le champ vide */
  required?: boolean;
}

/**
 * Édition visuelle inline — TEXTE BRUT UNIQUEMENT (anti-XSS, sans injection HTML).
 * Préserve la balise HTML (Hn/p/span) et le design Tailwind CSS.
 */
export function EditableText({
  scope,
  path,
  value,
  as: Tag = "span",
  className = "",
  label,
  maxLength,
  required = false,
}: EditableTextProps) {
  const {
    isEditMode,
    dirtyFields,
    publishedOverlay,
    resetVersion,
    updateField,
  } = useEditor();
  const ref = useRef<HTMLElement | null>(null);
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [charCount, setCharCount] = useState(value.length);

  const key = `${scope}::${path}`;
  const draftEntry = dirtyFields[key] ?? publishedOverlay[key];
  const displayValue =
    draftEntry && typeof draftEntry.value === "string"
      ? draftEntry.value
      : value;

  useEffect(() => {
    if (!isEditMode || !ref.current) return;
    if (document.activeElement === ref.current) return;
    if (ref.current.textContent !== displayValue) {
      ref.current.textContent = displayValue;
    }
    setCharCount((ref.current.textContent ?? "").length);
  }, [isEditMode, displayValue, resetVersion]);

  if (!isEditMode) {
    return <Tag className={className}>{displayValue}</Tag>;
  }

  const isEmptyError = required && focused && charCount === 0;
  const nearLimit = Boolean(
    maxLength && focused && charCount >= maxLength * 0.85
  );
  const showLabelBadge = Boolean(label && (hovered || focused));

  return (
    <span
      className="relative inline"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {showLabelBadge && (
        <span
          contentEditable={false}
          className="pointer-events-none absolute -top-6 left-0 z-40 whitespace-nowrap rounded bg-[#071230] px-1.5 py-0.5 text-[10px] font-bold tracking-normal text-white shadow"
        >
          {label}
        </span>
      )}

      {(nearLimit || isEmptyError) && (
        <span
          contentEditable={false}
          className={`pointer-events-none absolute -bottom-5 right-0 z-40 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-bold text-white shadow ${
            isEmptyError ? "bg-red-600" : "bg-[#071230]/85"
          }`}
        >
          {isEmptyError ? "Champ requis" : `${charCount}/${maxLength}`}
        </span>
      )}

      <Tag
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        title={label ? `Modifier : ${label}` : "Cliquer pour modifier"}
        onFocus={() => {
          if (ref.current) {
            setCharCount((ref.current.textContent ?? "").length);
          }
          setFocused(true);
        }}
        onBlur={() => {
          setFocused(false);
          if (
            required &&
            ref.current &&
            !(ref.current.textContent ?? "").trim()
          ) {
            ref.current.textContent = value;
            updateField(scope, path, value);
            setCharCount(value.length);
          }
        }}
        onClick={(e: React.MouseEvent<HTMLElement>) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onKeyDown={(e: React.KeyboardEvent<HTMLElement>) => {
          if (
            maxLength &&
            e.key.length === 1 &&
            !e.ctrlKey &&
            !e.metaKey &&
            (e.currentTarget.textContent ?? "").length >= maxLength
          ) {
            const sel = window.getSelection();
            if (!sel || sel.toString().length === 0) {
              e.preventDefault();
            }
          }
        }}
        onPaste={(e: React.ClipboardEvent<HTMLElement>) => {
          e.preventDefault();
          let plainText = e.clipboardData.getData("text/plain");
          if (maxLength) {
            const currentLen = (e.currentTarget.textContent ?? "").length;
            const remaining = Math.max(0, maxLength - currentLen);
            plainText = plainText.slice(0, remaining);
          }
          document.execCommand("insertText", false, plainText);
        }}
        onInput={(e: React.FormEvent<HTMLElement>) => {
          const text = e.currentTarget.textContent ?? "";
          setCharCount(text.length);
          if (required && !text.trim()) return;
          updateField(scope, path, text);
        }}
        className={`${className} cursor-text rounded-sm outline-1 outline-dashed outline-transparent transition hover:outline-[#2ca5da] focus:outline-2 focus:outline-solid focus:outline-[#2ca5da]`}
      />
    </span>
  );
}
