"use client";

import { useEditor } from "./EditorProvider";

interface ArticleDraftImageProps {
  articleIndex: number;
  scope?: string;
  initialSrc?: string;
  alt: string;
  className?: string;
}

export function ArticleDraftImage({
  articleIndex,
  scope = "articles",
  initialSrc,
  alt,
  className = "",
}: ArticleDraftImageProps) {
  const { dirtyFields, publishedOverlay } = useEditor();
  const key = `${scope}::items.${articleIndex}.image`;
  const draftValue = dirtyFields[key]?.value ?? publishedOverlay[key]?.value;
  const src =
    typeof draftValue === "string" && draftValue.trim()
      ? draftValue
      : initialSrc;

  if (!src) return null;

  return <img src={src} alt={alt} className={className} />;
}
