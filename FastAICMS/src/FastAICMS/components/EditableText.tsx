"use client";

import { useEffect, useRef, useState, type ElementType } from "react";
import { Bold, Italic, Underline } from "lucide-react";
import { useEditor } from "./EditorProvider";
import { ColorPickerPopover } from "./ColorPickerPopover";

export interface EditableTextProps {
  file: string;
  path: string;
  value: string;
  as?: ElementType;
  className?: string;
  label?: string;
  allowFormatting?: boolean;
  allowBlockHtml?: boolean;
  maxLength?: number;
  required?: boolean;
}

const HAS_HTML_REGEX = /<(b|strong|i|em|u|font|span|p|h2|h3|h4|ul|ol|li|br|blockquote|a)\b/i;
const BLOCK_TAGS = new Set([
  "p",
  "h2",
  "h3",
  "h4",
  "ul",
  "ol",
  "li",
  "br",
  "blockquote",
]);

function sanitizeInlineHtml(html: string, allowBlockHtml = false): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/\s+on\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript\s*:/gi, "")
    .replace(
      /<\/?([a-z0-9-]+)([^>]*)>/gi,
      (match, rawTag: string, rawAttrs: string) => {
        const tag = rawTag.toLowerCase();
        const isClosing = match.startsWith("</");
        if (
          tag === "b" ||
          tag === "strong" ||
          tag === "i" ||
          tag === "em" ||
          tag === "u"
        ) {
          return isClosing ? `</${tag}>` : `<${tag}>`;
        }
        if (allowBlockHtml && tag === "div") {
          return isClosing ? "</p>" : "<p>";
        }
        if (allowBlockHtml && BLOCK_TAGS.has(tag)) {
          if (tag === "br") return "<br />";
          return isClosing ? `</${tag}>` : `<${tag}>`;
        }
        if (allowBlockHtml && tag === "a") {
          if (isClosing) return "</a>";
          const hrefMatch = rawAttrs.match(
            /href\s*=\s*["']([^"']+)["']/i
          );
          const href = hrefMatch ? hrefMatch[1].trim() : "";
          const safeHref =
            href.startsWith("https://") ||
            href.startsWith("http://") ||
            href.startsWith("/") ||
            href.startsWith("mailto:") ||
            href.startsWith("tel:")
              ? href
              : "#";
          return `<a href="${safeHref}">`;
        }
        if (tag === "font") {
          if (isClosing) return "</font>";
          const colorMatch = rawAttrs.match(
            /color\s*=\s*["']?(#[0-9a-fA-F]{3,6})["']?/i
          );
          return colorMatch ? `<font color="${colorMatch[1]}">` : "<font>";
        }
        if (tag === "span") {
          if (isClosing) return "</span>";
          const styleMatch = rawAttrs.match(
            /style\s*=\s*["'][^"']*color\s*:\s*(#[0-9a-fA-F]{3,6}|rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\))/i
          );
          return styleMatch
            ? `<span style="color: ${styleMatch[1]}">`
            : "<span>";
        }
        return "";
      }
    );
}

const SITE_COLORS = [
  "#062462",
  "#071230",
  "#2ca5da",
  "#135476",
  "#ba7f2e",
  "#475569",
  "#000000",
  "#ffffff",
  "#dc2626",
  "#16a34a",
  "#f59e0b",
];

function rgbToHex(rgb: string): string | null {
  const match = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) return null;
  const r = Number(match[1]).toString(16).padStart(2, "0");
  const g = Number(match[2]).toString(16).padStart(2, "0");
  const b = Number(match[3]).toString(16).padStart(2, "0");
  return `#${r}${g}${b}`.toLowerCase();
}

export function EditableText({
  file,
  path,
  value,
  as: Tag = "span",
  className = "",
  label,
  allowFormatting = false,
  allowBlockHtml = false,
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
  const savedRangeRef = useRef<Range | null>(null);
  const colorOpenRef = useRef(false);
  const [focused, setFocused] = useState(false);
  const [currentColor, setCurrentColor] = useState<string>("#062462");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [charCount, setCharCount] = useState(0);

  const key = `${file}::${path}`;
  const draftEntry = dirtyFields[key] ?? publishedOverlay[key];
  const displayValue =
    draftEntry && typeof draftEntry.value === "string"
      ? draftEntry.value
      : value;

  useEffect(() => {
    if (!isEditMode || !ref.current) return;
    if (document.activeElement === ref.current) return;
    if ((allowFormatting || allowBlockHtml) && HAS_HTML_REGEX.test(displayValue)) {
      const clean = sanitizeInlineHtml(displayValue, allowBlockHtml);
      if (ref.current.innerHTML !== clean) {
        ref.current.innerHTML = clean;
      }
    } else if (ref.current.textContent !== displayValue) {
      ref.current.textContent = displayValue;
    }
    setCharCount((ref.current.textContent ?? "").length);
  }, [isEditMode, displayValue, resetVersion, allowFormatting, allowBlockHtml]);

  if (!isEditMode) {
    if ((allowFormatting || allowBlockHtml) && HAS_HTML_REGEX.test(displayValue)) {
      return (
        <Tag
          className={className}
          dangerouslySetInnerHTML={{
            __html: sanitizeInlineHtml(displayValue, allowBlockHtml),
          }}
        />
      );
    }
    return <Tag className={className}>{displayValue}</Tag>;
  }

  function saveSelection() {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  }

  function applyCommand(command: string, commandValue?: string) {
    if (!ref.current || !allowFormatting) return;
    ref.current.focus();
    if (savedRangeRef.current) {
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(savedRangeRef.current);
      }
    }
    document.execCommand(command, false, commandValue);
    const html = sanitizeInlineHtml(ref.current.innerHTML, allowBlockHtml);
    updateField(file, path, html);
  }

  const swatches = [
    currentColor,
    ...SITE_COLORS.filter(
      (c) => c.toLowerCase() !== currentColor.toLowerCase()
    ),
  ];

  const isEmptyError = required && focused && charCount === 0;
  const nearLimit = Boolean(maxLength && focused && charCount >= maxLength * 0.85);

  return (
    <span className="relative inline">
      {focused && allowFormatting && (
        <span
          contentEditable={false}
          onClick={(e) => e.stopPropagation()}
          className="absolute -top-10 left-0 z-50 inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#071230] px-1.5 py-1 text-white shadow-lg"
        >
          <button
            type="button"
            title="Gras"
            onMouseDown={(e) => {
              e.preventDefault();
              saveSelection();
            }}
            onClick={() => applyCommand("bold")}
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded hover:bg-white/15"
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Italique"
            onMouseDown={(e) => {
              e.preventDefault();
              saveSelection();
            }}
            onClick={() => applyCommand("italic")}
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded hover:bg-white/15"
          >
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Souligné"
            onMouseDown={(e) => {
              e.preventDefault();
              saveSelection();
            }}
            onClick={() => applyCommand("underline")}
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded hover:bg-white/15"
          >
            <Underline className="h-3.5 w-3.5" />
          </button>

          <span className="mx-0.5 h-4 w-px bg-slate-600" />

          {swatches.map((hex, idx) => (
            <button
              key={hex}
              type="button"
              title={idx === 0 ? `Couleur actuelle (${hex})` : hex}
              onMouseDown={(e) => {
                e.preventDefault();
                saveSelection();
              }}
              onClick={() => {
                setCurrentColor(hex);
                applyCommand("foreColor", hex);
              }}
              style={{ backgroundColor: hex }}
              className={`h-4 w-4 cursor-pointer rounded-sm border transition hover:scale-110 ${
                idx === 0
                  ? "border-white ring-1 ring-[#2ca5da]"
                  : "border-white/30"
              }`}
            />
          ))}

          <button
            type="button"
            title="Autre couleur"
            onMouseDown={(e) => {
              e.preventDefault();
              saveSelection();
              colorOpenRef.current = true;
            }}
            onClick={() => setPickerOpen((v) => !v)}
            className="ml-0.5 flex h-5 w-5 cursor-pointer items-center justify-center rounded border border-white/25 text-[11px] font-bold text-white hover:bg-white/15"
          >
            +
          </button>

          {pickerOpen && (
            <ColorPickerPopover
              onPick={(hex) => {
                setCurrentColor(hex);
                applyCommand("foreColor", hex);
              }}
              onClose={() => {
                colorOpenRef.current = false;
                setPickerOpen(false);
              }}
            />
          )}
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
            const hex = rgbToHex(window.getComputedStyle(ref.current).color);
            if (hex) setCurrentColor(hex);
            setCharCount((ref.current.textContent ?? "").length);
          }
          setFocused(true);
        }}
        onBlur={() =>
          setTimeout(() => {
            if (!colorOpenRef.current) setFocused(false);
            // Si le champ est requis et vide, restaure la valeur initiale
            if (
              required &&
              ref.current &&
              !(ref.current.textContent ?? "").trim()
            ) {
              ref.current.textContent = value;
              updateField(file, path, value);
              setCharCount(value.length);
            }
          }, 150)
        }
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
          const nextValue = allowFormatting || allowBlockHtml
            ? HAS_HTML_REGEX.test(e.currentTarget.innerHTML)
              ? sanitizeInlineHtml(e.currentTarget.innerHTML, allowBlockHtml)
              : text
            : text;
          updateField(file, path, nextValue);
        }}
        className={`${className} cursor-text rounded-sm outline-1 outline-dashed outline-transparent transition hover:outline-[#2ca5da] focus:outline-2 focus:outline-solid focus:outline-[#2ca5da]`}
      />
    </span>
  );
}
