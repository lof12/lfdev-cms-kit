"use client";

import { useState } from "react";
import { Plus, Save, Tag, Trash2, X } from "lucide-react";
import { useEditor } from "./EditorProvider";

export interface BlogArticleEntry {
  id: string | number;
  title: string;
  slug: string;
  category: string;
}

interface BlogEditorModalProps {
  initialArticles: BlogArticleEntry[];
  initialCategories?: string[];
  blogFile?: string;
  onClose: () => void;
}

function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "");
}

export function BlogEditorModal({
  initialArticles,
  initialCategories = [],
  blogFile = "articles.json",
  onClose,
}: BlogEditorModalProps) {
  const { dirtyFields, publishedOverlay, updateField } = useEditor();
  const [tab, setTab] = useState<"articles" | "categories">("articles");
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [articles, setArticles] = useState<
    Array<BlogArticleEntry & { initialSlug: string }>
  >(() =>
    initialArticles.map((a, idx) => {
      const readDraft = (field: "title" | "slug" | "category") => {
        const key = `${blogFile}::${idx}.${field}`;
        const v = dirtyFields[key]?.value ?? publishedOverlay[key]?.value;
        return typeof v === "string" ? v : a[field];
      };
      return {
        ...a,
        initialSlug: a.slug,
        title: readDraft("title"),
        slug: readDraft("slug"),
        category: readDraft("category"),
      };
    })
  );
  const [categories, setCategories] = useState<string[]>(() => {
    const unique = new Set([
      ...initialCategories,
      ...initialArticles.map((a) => a.category).filter(Boolean),
    ]);
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  });
  const [newCategory, setNewCategory] = useState("");
  const [renamingIndex, setRenamingIndex] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState("");

  function handleAddCategory() {
    const clean = newCategory.trim();
    if (!clean || categories.includes(clean)) return;
    setCategories((prev) => [...prev, clean]);
    setNewCategory("");
  }

  function handleRenameCategory(oldName: string, nextNameRaw: string) {
    const nextName = nextNameRaw.trim();
    if (!nextName || nextName === oldName) {
      setRenamingIndex(null);
      return;
    }
    setCategories((prev) => prev.map((c) => (c === oldName ? nextName : c)));
    setArticles((prev) =>
      prev.map((article, idx) => {
        if (article.category === oldName) {
          updateField(blogFile, `${idx}.category`, nextName);
          return { ...article, category: nextName };
        }
        return article;
      })
    );
    setRenamingIndex(null);
  }

  function handleDeleteCategory(name: string) {
    const fallback = categories.find((c) => c !== name) || "Général";
    const count = articles.filter((a) => a.category === name).length;
    if (count > 0) {
      const ok = window.confirm(
        `${count} article(s) utilisent "${name}". Ils seront passés en "${fallback}". Continuer ?`
      );
      if (!ok) return;
      setArticles((prev) =>
        prev.map((article, idx) => {
          if (article.category === name) {
            updateField(blogFile, `${idx}.category`, fallback);
            return { ...article, category: fallback };
          }
          return article;
        })
      );
      if (!categories.includes(fallback)) {
        setCategories((prev) => [...prev.filter((c) => c !== name), fallback]);
        return;
      }
    }
    setCategories((prev) => prev.filter((c) => c !== name));
  }

  function handleArticleFieldChange(
    articleId: string | number,
    field: "title" | "category",
    value: string
  ) {
    const idx = articles.findIndex((a) => a.id === articleId);
    if (idx === -1) return;
    if (field === "title") {
      const nextSlug = slugify(value);
      setArticles((prev) =>
        prev.map((a) =>
          a.id === articleId ? { ...a, title: value, slug: nextSlug } : a
        )
      );
      updateField(blogFile, `${idx}.title`, value);
      updateField(blogFile, `${idx}.slug`, nextSlug);
      return;
    }
    setArticles((prev) =>
      prev.map((a) => (a.id === articleId ? { ...a, category: value } : a))
    );
    updateField(blogFile, `${idx}.category`, value);
  }

  const filtered = articles.filter((a) => {
    if (selectedCategory !== "ALL" && a.category !== selectedCategory) {
      return false;
    }
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      a.title.toLowerCase().includes(q) ||
      a.slug.toLowerCase().includes(q) ||
      a.category.toLowerCase().includes(q)
    );
  });

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white text-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="font-heading text-lg font-extrabold text-[#062462]">
            Gérer le blog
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

        <div className="flex gap-2 border-b border-slate-200 bg-slate-50 px-6 py-2.5">
          <button
            type="button"
            onClick={() => setTab("articles")}
            className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
              tab === "articles"
                ? "bg-[#062462] text-white"
                : "text-slate-600 hover:bg-slate-200"
            }`}
          >
            Articles ({articles.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("categories")}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
              tab === "categories"
                ? "bg-[#062462] text-white"
                : "text-slate-600 hover:bg-slate-200"
            }`}
          >
            <Tag className="h-3.5 w-3.5" />
            Catégories ({categories.length})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {tab === "articles" ? (
            <div className="space-y-4">
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Rechercher un article..."
                  className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-[#2ca5da]"
                />
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  aria-label="Filtrer par catégorie"
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 outline-none focus:border-[#2ca5da] sm:w-52"
                >
                  <option value="ALL">Toutes les catégories</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-3">
                {filtered.map((article) => (
                  <div
                    key={article.id}
                    className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5"
                  >
                    <div className="grid gap-2.5 sm:grid-cols-[1fr_180px]">
                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-slate-500">
                          Titre
                        </span>
                        <input
                          value={article.title}
                          onChange={(e) =>
                            handleArticleFieldChange(
                              article.id,
                              "title",
                              e.target.value
                            )
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 outline-none focus:border-[#2ca5da]"
                        />
                      </label>

                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-slate-500">
                          Catégorie
                        </span>
                        <select
                          value={article.category}
                          onChange={(e) =>
                            handleArticleFieldChange(
                              article.id,
                              "category",
                              e.target.value
                            )
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-[#2ca5da]"
                        >
                          {categories.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
                      <p className="min-w-0 truncate font-mono text-[11px] text-slate-400">
                        /blog/{article.slug}
                      </p>

                      <a
                        href={`/blog/${article.initialSlug}`}
                        className="shrink-0 rounded-lg border border-[#2ca5da] bg-white px-3 py-1.5 text-xs font-semibold text-[#2ca5da] transition hover:bg-[#2ca5da]/10"
                      >
                        Modifier l&apos;article
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex gap-2">
                <input
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleAddCategory();
                  }}
                  placeholder="Nouvelle catégorie (ex: Actualités)"
                  className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-[#2ca5da]"
                />
                <button
                  type="button"
                  onClick={handleAddCategory}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#2ca5da] px-4 py-2 text-xs font-bold text-white hover:bg-[#2390c0]"
                >
                  <Plus className="h-4 w-4" />
                  Ajouter
                </button>
              </div>

              <p className="text-[11px] text-slate-500">
                Astuce : une nouvelle catégorie est conservée dès qu&apos;au moins un article lui est assigné dans l&apos;onglet Articles.
              </p>

              <div className="space-y-2">
                {categories.map((cat, idx) => {
                  const count = articles.filter((a) => a.category === cat).length;
                  const isRenaming = renamingIndex === idx;
                  return (
                    <div
                      key={cat}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5"
                    >
                      {isRenaming ? (
                        <input
                          value={renameValue}
                          autoFocus
                          onChange={(e) => setRenameValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              handleRenameCategory(cat, renameValue);
                            }
                          }}
                          className="flex-1 rounded-lg border border-[#2ca5da] bg-white px-2.5 py-1 text-xs font-semibold outline-none"
                        />
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-[#062462]">
                            {cat}
                          </span>
                          <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-500">
                            {count} article{count > 1 ? "s" : ""}
                          </span>
                        </div>
                      )}

                      <div className="flex items-center gap-1.5">
                        {isRenaming ? (
                          <button
                            type="button"
                            onClick={() => handleRenameCategory(cat, renameValue)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-700"
                          >
                            <Save className="h-3 w-3" />
                            Valider
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingIndex(idx);
                              setRenameValue(cat);
                            }}
                            className="cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            Renommer
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteCategory(cat)}
                          className="cursor-pointer rounded-lg p-1.5 text-red-500 hover:bg-red-50"
                          title="Supprimer la catégorie"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <p className="text-[11px] text-slate-500">
            Les changements sont ajoutés à votre brouillon (Enregistrer / Publier).
          </p>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg bg-[#062462] px-4 py-2 text-xs font-bold text-white hover:bg-[#071230]"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}
