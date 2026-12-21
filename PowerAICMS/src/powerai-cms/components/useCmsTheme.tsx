"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const MODAL_PORTAL_CSS = `
.powerai-cms-overlay {
  position: fixed !important;
  inset: 0 !important;
  z-index: 2147483000 !important;
  isolation: isolate !important;
}
`;

export function CmsModalPortal({
  children,
  onBackdropClick,
}: {
  children: ReactNode;
  onBackdropClick?: () => void;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  if (!mounted) return null;

  return createPortal(
    <>
      <style>{MODAL_PORTAL_CSS}</style>
      <div
        className="powerai-cms-overlay fixed inset-0 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[3px]"
        data-cms-theme="light"
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 2147483000,
          isolation: "isolate",
        }}
        onClick={onBackdropClick}
      >
        <div className="contents" onClick={(e) => e.stopPropagation()}>
          {children}
        </div>
      </div>
    </>,
    document.body
  );
}
