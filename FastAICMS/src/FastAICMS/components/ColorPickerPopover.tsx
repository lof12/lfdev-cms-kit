"use client";

import { useRef, useState } from "react";
import { X } from "lucide-react";

function hsvToHex(h: number, s: number, v: number): string {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (n: number) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

interface ColorPickerPopoverProps {
  onPick: (hex: string) => void;
  onClose: () => void;
}

export function ColorPickerPopover({
  onPick,
  onClose,
}: ColorPickerPopoverProps) {
  const [hue, setHue] = useState(215);
  const [sat, setSat] = useState(0.8);
  const [val, setVal] = useState(0.7);
  const squareRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  function updateSquare(clientX: number, clientY: number) {
    const el = squareRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const s = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const v = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
    setSat(s);
    setVal(v);
    onPick(hsvToHex(hue, s, v));
  }

  return (
    <div
      contentEditable={false}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="absolute left-full top-0 z-[60] ml-2 w-56 rounded-xl border border-slate-700 bg-[#1e252b] p-3 text-white shadow-2xl"
    >
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-semibold text-white">
          Couleur du texte
        </span>
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
          aria-label="Fermer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Carré Saturation / Luminosité */}
      <div
        ref={squareRef}
        onPointerDown={(e) => {
          e.preventDefault();
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateSquare(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          updateSquare(e.clientX, e.clientY);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        style={{
          backgroundColor: `hsl(${hue}, 100%, 50%)`,
          backgroundImage:
            "linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)",
        }}
        className="relative h-40 w-full cursor-crosshair overflow-hidden rounded-lg border border-black/30"
      >
        <span
          style={{
            left: `${sat * 100}%`,
            top: `${(1 - val) * 100}%`,
          }}
          className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow"
        />
      </div>

      {/* Barre arc-en-ciel (Teinte) */}
      <input
        type="range"
        min={0}
        max={360}
        value={hue}
        onChange={(e) => {
          const nextHue = Number(e.target.value);
          setHue(nextHue);
          onPick(hsvToHex(nextHue, sat, val));
        }}
        style={{
          background:
            "linear-gradient(to right, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)",
        }}
        className="mt-3 h-3 w-full cursor-pointer appearance-none rounded-full [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-slate-700 [&::-webkit-slider-thumb]:bg-white"
      />
    </div>
  );
}
