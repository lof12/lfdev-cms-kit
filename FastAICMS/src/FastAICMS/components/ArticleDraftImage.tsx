"use client";

import { useEditor } from "./EditorProvider";

interface ArticleDraftImageProps {
  articleIndex: number;
  file?: string;
  initialSrc?: string;
  alt: string;
  className?: string;
}

export function ArticleDraftImage({
  articleIndex,
  file = "articles.json",
  initialSrc,
  alt,
  className = "",
}: ArticleDraftImageProps) {
  const { dirtyFields, publishedOverlay } = useEditor();
  const key = `${file}::${articleIndex}.image`;
  const draftValue = dirtyFields[key]?.value ?? publishedOverlay[key]?.value;
  const src =
    typeof draftValue === "string" && draftValue.trim()
      ? draftValue
      : initialSrc;

  if (!src) return null;

  return <img src={src} alt={alt} className={className} />;
}
