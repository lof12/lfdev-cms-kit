"use client";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Award,
  BadgeCheck,
  Briefcase,
  Building2,
  Calendar,
  Car,
  CheckCircle2,
  Clock,
  Cpu,
  CreditCard,
  Download,
  Droplets,
  Euro,
  FileCheck,
  Flame,
  Gauge,
  Hammer,
  Headphones,
  Heart,
  HelpCircle,
  Home,
  Info,
  KeyRound,
  Leaf,
  Lightbulb,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
  ThumbsUp,
  Timer,
  Truck,
  Umbrella,
  UploadCloud,
  Users,
  Utensils,
  Wrench,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useEditor } from "./EditorProvider";

export const ICON_MAP: Record<string, LucideIcon> = {
  Award,
  Clock,
  ShieldCheck,
  BadgeCheck,
  CheckCircle2,
  Wrench,
  Hammer,
  Droplets,
  Flame,
  Zap,
  KeyRound,
  Lock,
  Gauge,
  Lightbulb,
  Phone,
  Mail,
  MapPin,
  Home,
  Building2,
  Car,
  Cpu,
  Download,
  Truck,
  UploadCloud,
  Users,
  Utensils,
  Briefcase,
  Calendar,
  Timer,
  Euro,
  CreditCard,
  FileCheck,
  Star,
  Heart,
  ThumbsUp,
  Sparkles,
  Settings,
  Search,
  Info,
  HelpCircle,
  Headphones,
  MessageSquare,
  Umbrella,
  Leaf,
  Sun,
};

const ICON_NAMES = Object.keys(ICON_MAP);

export interface EditableIconProps {
  scope: string;
  path: string;
  value?: string;
  fallback?: string;
  className?: string;
  label?: string;
}

export function EditableIcon({
  scope,
  path,
  value,
  fallback = "Award",
  className = "h-8 w-8 text-[#062462]",
  label,
}: EditableIconProps) {
  const { isEditMode, dirtyFields, publishedOverlay, updateField } =
    useEditor();
  const key = `${scope}::${path}`;
  const draftValue = dirtyFields[key]?.value ?? publishedOverlay[key]?.value;
  const selected =
    typeof draftValue === "string" && draftValue
      ? draftValue
      : value || fallback;
  const [open, setOpen] = useState(false);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [query, setQuery] = useState("");
  const [fullIcons, setFullIcons] = useState<Record<string, LucideIcon> | null>(
    null
  );
  const [loadingFull, setLoadingFull] = useState(false);

  const registry = fullIcons ?? ICON_MAP;
  const activeName =
    selected && registry[selected]
      ? selected
      : selected && ICON_MAP[selected]
        ? selected
        : fallback;
  const Icon = registry[activeName] || ICON_MAP[activeName] || Award;

  if (!isEditMode) {
    return <Icon className={className} />;
  }

  const allNames = fullIcons ? Object.keys(fullIcons) : ICON_NAMES;
  const filtered = allNames
    .filter((name) =>
      name.toLowerCase().includes(query.trim().toLowerCase())
    )
    .slice(0, 120);

  async function loadFullLibrary() {
    if (fullIcons || loadingFull) return;
    setLoadingFull(true);
    try {
      const mod = await import("lucide-react");
      if (mod.icons) {
        setFullIcons(mod.icons as unknown as Record<string, LucideIcon>);
      }
    } finally {
      setLoadingFull(false);
    }
  }

  return (
    <div className="relative inline-block">
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!open && triggerRef.current) {
            const rect = triggerRef.current.getBoundingClientRect();
            const width = 288;
            const left = Math.max(
              12,
              Math.min(rect.left, window.innerWidth - width - 12)
            );
            const spaceBelow = window.innerHeight - rect.bottom;
            const top =
              spaceBelow >= 340
                ? rect.bottom + 8
                : Math.max(12, rect.top - 340);
            setPopoverPos({ top, left });
          }
          setOpen((v) => !v);
        }}
        title={
          label
            ? `Changer l'icône : ${label}`
            : "Cliquer pour changer l'icône"
        }
        className="cursor-pointer rounded-lg p-1 outline-1 outline-dashed outline-transparent transition hover:bg-[#2ca5da]/10 hover:outline-[#2ca5da]"
      >
        <Icon className={className} />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <>
            <div
              style={{
                position: "fixed",
                inset: 0,
                zIndex: 2147482999,
              }}
              onClick={() => setOpen(false)}
            />
            <div
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              style={{
                position: "fixed",
                top: popoverPos.top,
                left: popoverPos.left,
                zIndex: 2147483000,
              }}
              className="w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-2xl"
            >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-bold text-[#062462]">
              Choisir une icône
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Fermer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher (ex: Shield, Wrench...)"
            className="mb-2 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-[#071230] outline-none focus:border-[#2ca5da]"
          />

          <div className="grid max-h-48 grid-cols-6 gap-1.5 overflow-y-auto">
            {filtered.map((name) => {
              const Candidate = registry[name];
              if (!Candidate) return null;
              const active = name === activeName;
              return (
                <button
                  key={name}
                  type="button"
                  title={name}
                  onClick={() => {
                    updateField(scope, path, name);
                    setOpen(false);
                  }}
                  className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border transition ${
                    active
                      ? "border-[#2ca5da] bg-[#2ca5da]/15 text-[#062462]"
                      : "border-transparent text-slate-600 hover:border-slate-200 hover:bg-slate-100 hover:text-[#062462]"
                  }`}
                >
                  <Candidate className="h-4 w-4" />
                </button>
              );
            })}
          </div>

          {!fullIcons && (
            <button
              type="button"
              onClick={loadFullLibrary}
              disabled={loadingFull}
              className="mt-2.5 w-full cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-[#062462] transition hover:bg-[#2ca5da]/10 disabled:opacity-60"
            >
              {loadingFull
                ? "Chargement des 1 500+ icônes..."
                : "Charger toute la bibliothèque (1 500+)"}
            </button>
          )}
            </div>
          </>,
          document.body
        )}
    </div>
  );
}
