"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";

const DRAFT_STORAGE_KEY = "powerai_cms_drafts_v1";

export interface DirtyChange {
  scope: string;
  path: string;
  value: unknown;
}

interface EditorContextValue {
  isEditMode: boolean;
  previewMode: boolean;
  dirtyFields: Record<string, DirtyChange>;
  publishedOverlay: Record<string, DirtyChange>;
  dirtyCount: number;
  hasUnsavedChanges: boolean;
  resetVersion: number;
  saving: boolean;
  message: string | null;
  error: string | null;
  updateField: (scope: string, path: string, value: unknown) => void;
  saveDraft: () => void;
  resetAll: () => void;
  publish: () => Promise<void>;
  togglePreview: () => void;
  logout: () => Promise<void>;
  clearMessage: () => void;
}

const EditorContext = createContext<EditorContextValue>({
  isEditMode: false,
  previewMode: false,
  dirtyFields: {},
  publishedOverlay: {},
  dirtyCount: 0,
  hasUnsavedChanges: false,
  resetVersion: 0,
  saving: false,
  message: null,
  error: null,
  updateField: () => {},
  saveDraft: () => {},
  resetAll: () => {},
  publish: async () => {},
  togglePreview: () => {},
  logout: async () => {},
  clearMessage: () => {},
});

export function EditorProvider({
  initialEditMode,
  children,
}: {
  initialEditMode: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const [authEditMode, setAuthEditMode] = useState(initialEditMode);
  const [previewMode, setPreviewMode] = useState(false);
  const [dirtyFields, setDirtyFields] = useState<Record<string, DirtyChange>>(
    {}
  );
  const [publishedOverlay, setPublishedOverlay] = useState<
    Record<string, DirtyChange>
  >({});
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [resetVersion, setResetVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const dirtyCount = Object.keys(dirtyFields).length;
  // Quand previewMode est actif, les composants Editable* s'affichent comme pour un visiteur
  const isEditMode = authEditMode && !previewMode;

  // Restauration automatique des brouillons locaux depuis localStorage
  useEffect(() => {
    if (!authEditMode) return;
    try {
      const saved = window.localStorage.getItem(DRAFT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Record<string, DirtyChange>;
        if (parsed && typeof parsed === "object") {
          const count = Object.keys(parsed).length;
          if (count > 0) {
            setDirtyFields(parsed);
            setMessage(`${count} modification(s) en brouillon restaurée(s).`);
          }
        }
      }
    } catch {
      // Ignore
    }
  }, [authEditMode]);

  // Sauvegarde auto dans localStorage à chaque changement
  useEffect(() => {
    if (!authEditMode) return;
    try {
      if (dirtyCount > 0) {
        window.localStorage.setItem(
          DRAFT_STORAGE_KEY,
          JSON.stringify(dirtyFields)
        );
      } else {
        window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      }
    } catch {
      // Ignore
    }
  }, [authEditMode, dirtyFields, dirtyCount]);

  // Alerte beforeunload si modifications non publiées
  useEffect(() => {
    if (!authEditMode || dirtyCount === 0) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [authEditMode, dirtyCount]);

  const updateField = useCallback(
    (scope: string, path: string, value: unknown) => {
      const key = `${scope}::${path}`;
      setMessage(null);
      setError(null);
      setDirtyFields((prev) => ({
        ...prev,
        [key]: { scope, path, value },
      }));
      setHasUnsavedChanges(true);
    },
    []
  );

  const saveDraft = useCallback(() => {
    try {
      window.localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify(dirtyFields)
      );
      setError(null);
      setHasUnsavedChanges(false);
      setMessage(
        dirtyCount > 0
          ? `Brouillon enregistré (${dirtyCount} modif${dirtyCount > 1 ? "s" : ""}).`
          : "Aucune modification à enregistrer."
      );
    } catch {
      setError("Impossible d'enregistrer le brouillon local.");
    }
  }, [dirtyFields, dirtyCount]);

  // Raccourci clavier Ctrl+S / Cmd+S pour enregistrer le brouillon local
  useEffect(() => {
    if (!authEditMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveDraft();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [authEditMode, saveDraft]);

  const resetAll = useCallback(() => {
    setDirtyFields({});
    setHasUnsavedChanges(false);
    setResetVersion((v) => v + 1);
    setMessage(null);
    setError(null);
    try {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }, []);

  const publish = useCallback(async () => {
    const changes = Object.values(dirtyFields);
    if (changes.length === 0) return;

    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/powerai-cms/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ changes }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Erreur lors de la publication.");
        setSaving(false);
        return;
      }

      setPublishedOverlay((prev) => ({ ...prev, ...dirtyFields }));
      setDirtyFields({});
      setHasUnsavedChanges(false);
      try {
        window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // Ignore
      }
      // Rafraîchit immédiatement les Server Components depuis Supabase (cache déjà revalidé)
      router.refresh();
      setMessage("Modifications publiées instantanément !");
    } catch {
      setError("Impossible de contacter le serveur.");
    } finally {
      setSaving(false);
    }
  }, [dirtyFields, router]);

  const togglePreview = useCallback(() => {
    setPreviewMode((prev) => !prev);
  }, []);

  const logout = useCallback(async () => {
    await fetch("/api/powerai-cms/auth", { method: "DELETE" });
    setDirtyFields({});
    setPublishedOverlay({});
    setPreviewMode(false);
    setAuthEditMode(false);
    try {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      window.sessionStorage.clear();
    } catch {
      // Ignore
    }
    window.location.href = "/";
  }, []);

  const clearMessage = useCallback(() => {
    setMessage(null);
    setError(null);
  }, []);

  useEffect(() => {
    if (!message && !error) return;
    const timer = window.setTimeout(() => {
      setMessage(null);
      setError(null);
    }, 12000);
    return () => window.clearTimeout(timer);
  }, [message, error]);

  return (
    <EditorContext.Provider
      value={{
        isEditMode,
        previewMode,
        dirtyFields,
        publishedOverlay,
        dirtyCount,
        hasUnsavedChanges,
        resetVersion,
        saving,
        message,
        error,
        updateField,
        saveDraft,
        resetAll,
        publish,
        togglePreview,
        logout,
        clearMessage,
      }}
    >
      {children}
    </EditorContext.Provider>
  );
}

export function useEditor() {
  return useContext(EditorContext);
}

export function useLiveContentValue<T>(
  scope: string,
  path: string,
  fallback: T
): T {
  const { dirtyFields, publishedOverlay } = useEditor();
  const key = `${scope}::${path}`;
  const entry = dirtyFields[key] ?? publishedOverlay[key];
  return entry !== undefined ? (entry.value as T) : fallback;
}
