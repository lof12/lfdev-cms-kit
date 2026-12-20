"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

const DRAFT_STORAGE_KEY = "fastai_cms_drafts_v1";

export interface DirtyChange {
  file: string;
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
  updateField: (file: string, path: string, value: unknown) => void;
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
  const [authEditMode, setAuthEditMode] = useState(initialEditMode);
  const [previewMode, setPreviewMode] = useState(false);
  const [dirtyFields, setDirtyFields] = useState<Record<string, DirtyChange>>(
    {}
  );
  const [publishedOverlay, setPublishedOverlay] = useState<
    Record<string, DirtyChange>
  >({});
  const hasMcpDraftsRef = useRef(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [resetVersion, setResetVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const dirtyCount = Object.keys(dirtyFields).length;
  // Quand previewMode est actif, les composants Editable* s'affichent comme pour un visiteur
  const isEditMode = authEditMode && !previewMode;

  // Restauration automatique des brouillons depuis localStorage + brouillons MCP
  useEffect(() => {
    if (!authEditMode) return;
    let localDrafts: Record<string, DirtyChange> = {};
    try {
      const saved = window.localStorage.getItem(DRAFT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Record<string, DirtyChange>;
        if (parsed && typeof parsed === "object") {
          localDrafts = parsed;
        }
      }
    } catch {
      // Ignore
    }

    fetch("/api/fastai-cms/drafts")
      .then((res) => (res.ok ? res.json() : { drafts: {} }))
      .then((data: { drafts?: Record<string, DirtyChange> }) => {
        const mcpDrafts = data.drafts && typeof data.drafts === "object" ? data.drafts : {};
        hasMcpDraftsRef.current = Object.keys(mcpDrafts).length > 0;
        const merged = { ...mcpDrafts, ...localDrafts };
        const count = Object.keys(merged).length;
        if (count > 0) {
          setDirtyFields(merged);
          setMessage(
            Object.keys(mcpDrafts).length > 0
              ? `${count} modification(s) en brouillon (incluant celles de l'IA). Vérifiez avant de publier.`
              : `${count} modification(s) en brouillon restaurée(s).`
          );
        }
      })
      .catch(() => {
        const count = Object.keys(localDrafts).length;
        if (count > 0) {
          setDirtyFields(localDrafts);
          setMessage(`${count} modification(s) en brouillon restaurée(s).`);
        }
      });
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
    (file: string, path: string, value: unknown) => {
      const key = `${file}::${path}`;
      setMessage(null);
      setError(null);
      setDirtyFields((prev) => ({
        ...prev,
        [key]: { file, path, value },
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

  // Raccourci clavier Ctrl+S / Cmd+S pour enregistrer le brouillon (sans commit GitHub)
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
    if (hasMcpDraftsRef.current) {
      hasMcpDraftsRef.current = false;
      fetch("/api/fastai-cms/drafts", { method: "DELETE" }).catch(() => {});
    }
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
      const res = await fetch("/api/fastai-cms/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ changes }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Erreur lors de la mise en ligne.");
        setSaving(false);
        return;
      }
      // Conserve l'aperçu des modifications publiées pendant que Vercel redéploie
      setPublishedOverlay((prev) => ({ ...prev, ...dirtyFields }));
      setDirtyFields({});
      setHasUnsavedChanges(false);
      // Ne supprime mcp-drafts.json que s'il contenait réellement des brouillons (évite un 2e build Vercel !)
      if (hasMcpDraftsRef.current) {
        hasMcpDraftsRef.current = false;
        fetch("/api/fastai-cms/drafts", { method: "DELETE" }).catch(() => {});
      }
      try {
        window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // Ignore
      }
      setMessage(
        "Modifications mises en ligne ! Le site sera à jour dans ~ 30 s."
      );
    } catch {
      setError("Impossible de contacter le serveur.");
    } finally {
      setSaving(false);
    }
  }, [dirtyFields]);

  const togglePreview = useCallback(() => {
    setPreviewMode((prev) => !prev);
  }, []);

  const logout = useCallback(async () => {
    await fetch("/api/fastai-cms/auth", { method: "DELETE" });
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
    }, 20000);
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
  file: string,
  path: string,
  fallback: T
): T {
  const { dirtyFields, publishedOverlay } = useEditor();
  const key = `${file}::${path}`;
  const entry = dirtyFields[key] ?? publishedOverlay[key];
  return entry !== undefined ? (entry.value as T) : fallback;
}
