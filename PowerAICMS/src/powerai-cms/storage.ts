import "server-only";
import crypto from "node:crypto";
import path from "node:path";
import { revalidatePath, revalidateTag, unstable_cache } from "next/cache";
import { detectSafeImageType, hasForbiddenKeys } from "./security";
import {
  CMS_AUDIT_LOG_TABLE,
  CMS_CONTENT_TABLE,
  CMS_DRAFTS_TABLE,
  CMS_MEDIA_BUCKET,
  getSupabaseAdminClient,
  getSupabasePublicClient,
  isSupabaseAdminConfigured,
  isSupabasePublicConfigured,
} from "./supabase";
import {
  ALLOWED_IMAGE_EXTENSIONS,
  ALLOWED_IMAGE_MIMES,
  MAX_IMAGE_BYTES,
  MAX_PAYLOAD_BYTES,
  MAX_UPDATES_PER_BATCH,
  applyDraftData,
  isValidMediaFilename,
  isValidScope,
  isValidUuid,
  normalizeScope,
  setNestedValue,
} from "./validation";

export {
  ALLOWED_IMAGE_EXTENSIONS,
  ALLOWED_IMAGE_MIMES,
  MAX_IMAGE_BYTES,
  MAX_PAYLOAD_BYTES,
  MAX_UPDATES_PER_BATCH,
  applyDraftData,
  isValidMediaFilename,
  isValidScope,
  isValidUuid,
  normalizeScope,
  setNestedValue,
};

export type ContentChangeSource = "edit-ui" | "mcp";
export type DraftStatus = "pending" | "published" | "rejected";

export interface CmsDraft {
  id: string;
  scope: string;
  data: Record<string, unknown>;
  source: ContentChangeSource;
  status: DraftStatus;
  createdAt: string;
}

export interface ContentScopeSummary {
  scope: string;
  updatedAt: string;
  updatedBy: string;
}

export interface ContentUpdate {
  scope: string;
  path: string;
  value: unknown;
}

export interface UploadedMediaResult {
  url: string;
  filename: string;
  mime: string;
  size: number;
}

const GLOBAL_CACHE_TAG = "cms-content";

function scopeCacheTag(scope: string): string {
  return `cms:${scope}`;
}

function cloneJsonObject(
  input: unknown
): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {};
  }
  return structuredClone(input) as Record<string, unknown>;
}

/**
 * Liste tous les scopes disponibles dans la table `cms_content`.
 */
export async function listScopes(): Promise<ContentScopeSummary[]> {
  const client = isSupabasePublicConfigured()
    ? getSupabasePublicClient()
    : getSupabaseAdminClient();

  const { data, error } = await client
    .from(CMS_CONTENT_TABLE)
    .select("scope, updated_at, updated_by")
    .order("scope", { ascending: true });

  if (error) {
    throw new Error(
      `Impossible de lister les scopes dans Supabase : ${error.message}`
    );
  }

  return (data ?? []).map((row) => ({
    scope: String(row.scope),
    updatedAt: String(row.updated_at ?? ""),
    updatedBy: String(row.updated_by ?? "edit-ui"),
  }));
}

async function fetchScopeRaw(
  scope: string
): Promise<Record<string, unknown> | null> {
  const client = isSupabasePublicConfigured()
    ? getSupabasePublicClient()
    : getSupabaseAdminClient();

  const { data, error } = await client
    .from(CMS_CONTENT_TABLE)
    .select("data")
    .eq("scope", scope)
    .maybeSingle();

  if (error) {
    throw new Error(
      `Impossible de lire le scope "${scope}" dans Supabase : ${error.message}`
    );
  }

  if (!data || !data.data || typeof data.data !== "object") {
    return null;
  }

  return data.data as Record<string, unknown>;
}

/**
 * Lit le JSONB d'un `scope` depuis `cms_content` avec cache Next.js taggé
 * (`cms-content` + `cms:${scope}`), invalidé instantanément à chaque sauvegarde.
 */
export async function getContent<
  T extends Record<string, unknown> = Record<string, unknown>,
>(rawScope: string): Promise<T> {
  const scope = normalizeScope(rawScope);
  if (!isValidScope(scope)) {
    throw new Error(`Scope de contenu non autorisé : "${rawScope}"`);
  }

  const readCached = unstable_cache(
    async () => fetchScopeRaw(scope),
    ["powerai-cms-scope", scope],
    { tags: [GLOBAL_CACHE_TAG, scopeCacheTag(scope)] }
  );

  const result = await readCached();
  if (!result) {
    throw new Error(
      `Scope "${scope}" introuvable dans la table ${CMS_CONTENT_TABLE}. Avez-vous exécuté le seed SQL ?`
    );
  }
  return result as T;
}

/**
 * Variante tolérante pour les pages Next.js : retourne `fallback` si le scope
 * n'est pas encore seedé ou si Supabase n'est pas configuré en dev local.
 */
export async function getContentOrFallback<
  T extends Record<string, unknown> = Record<string, unknown>,
>(rawScope: string, fallback: T): Promise<T> {
  if (!isSupabasePublicConfigured() && !isSupabaseAdminConfigured()) {
    return fallback;
  }
  try {
    const data = await getContent<T>(rawScope);
    return { ...fallback, ...data };
  } catch {
    return fallback;
  }
}

/**
 * Applique un lot de mises à jour partielles (dot-paths) sur un ou plusieurs scopes :
 * - Valide scopes, chemins, clés (anti prototype pollution) et taille max du payload.
 * - Enregistre l'état précédent et le nouvel état dans `cms_audit_log`.
 * - Met à jour uniquement les clés modifiées dans `cms_content`.
 * - Déclenche `revalidateTag('cms-content')`, `revalidateTag('cms:<scope>')`
 *   et `revalidatePath('/', 'layout')` pour une mise en ligne instantanée.
 */
export async function saveContentUpdates(
  updates: ContentUpdate[],
  source: ContentChangeSource
): Promise<{ updatedScopes: string[]; totalChanges: number }> {
  if (!Array.isArray(updates) || updates.length === 0) {
    return { updatedScopes: [], totalChanges: 0 };
  }
  if (updates.length > MAX_UPDATES_PER_BATCH) {
    throw new Error(
      `Trop de modifications simultanées (maximum ${MAX_UPDATES_PER_BATCH}).`
    );
  }

  const serializedBytes = Buffer.byteLength(JSON.stringify(updates), "utf-8");
  if (serializedBytes > MAX_PAYLOAD_BYTES) {
    throw new Error("Payload trop volumineux (maximum 1 Mo).");
  }

  if (hasForbiddenKeys(updates)) {
    throw new Error(
      "Clés JSON interdites détectées (protection prototype pollution)."
    );
  }

  const byScope = new Map<string, ContentUpdate[]>();
  for (const update of updates) {
    const scope = normalizeScope(update?.scope);
    const dotPath = String(update?.path ?? "").trim();
    if (!isValidScope(scope)) {
      throw new Error(`Scope non autorisé : "${update?.scope}"`);
    }
    if (!dotPath) {
      throw new Error(`Chemin vide pour le scope "${scope}".`);
    }
    const list = byScope.get(scope) ?? [];
    list.push({ scope, path: dotPath, value: update.value });
    byScope.set(scope, list);
  }

  const admin = getSupabaseAdminClient();
  const updatedScopes: string[] = [];
  let totalChanges = 0;

  for (const [scope, scopeUpdates] of byScope.entries()) {
    const { data: existingRow, error: readErr } = await admin
      .from(CMS_CONTENT_TABLE)
      .select("data")
      .eq("scope", scope)
      .maybeSingle();

    if (readErr) {
      throw new Error(
        `Erreur lors de la lecture du scope "${scope}" : ${readErr.message}`
      );
    }

    const previousData = cloneJsonObject(existingRow?.data);
    const nextData = cloneJsonObject(existingRow?.data);

    for (const ch of scopeUpdates) {
      setNestedValue(nextData, ch.path, ch.value);
    }

    // Traçabilité dans cms_audit_log avant la mise à jour (rollback facile)
    const { error: auditErr } = await admin.from(CMS_AUDIT_LOG_TABLE).insert({
      scope,
      previous_data: previousData,
      new_data: nextData,
      source,
    });

    if (auditErr) {
      throw new Error(
        `Erreur lors de l'enregistrement de l'audit pour "${scope}" : ${auditErr.message}`
      );
    }

    const { error: upsertErr } = await admin.from(CMS_CONTENT_TABLE).upsert(
      {
        scope,
        data: nextData,
        updated_at: new Date().toISOString(),
        updated_by: source,
      },
      { onConflict: "scope" }
    );

    if (upsertErr) {
      throw new Error(
        `Erreur lors de la sauvegarde du scope "${scope}" : ${upsertErr.message}`
      );
    }

    revalidateTag(scopeCacheTag(scope));
    updatedScopes.push(scope);
    totalChanges += scopeUpdates.length;
  }

  revalidateTag(GLOBAL_CACHE_TAG);
  revalidatePath("/", "layout");

  return { updatedScopes, totalChanges };
}

/**
 * Liste les images disponibles dans le bucket Supabase Storage `cms-media`.
 */
export async function listMediaFiles(): Promise<
  Array<{ name: string; url: string }>
> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin.storage
    .from(CMS_MEDIA_BUCKET)
    .list("", {
      limit: 200,
      sortBy: { column: "created_at", order: "desc" },
    });

  if (error) {
    throw new Error(
      `Impossible de lister les médias dans ${CMS_MEDIA_BUCKET} : ${error.message}`
    );
  }

  return (data ?? [])
    .filter((entry) => {
      if (!entry.name || entry.name.startsWith(".")) return false;
      return ALLOWED_IMAGE_EXTENSIONS.has(
        path.extname(entry.name).toLowerCase()
      );
    })
    .map((entry) => {
      const { data: pub } = admin.storage
        .from(CMS_MEDIA_BUCKET)
        .getPublicUrl(entry.name);
      return { name: entry.name, url: pub.publicUrl };
    });
}

/**
 * Upload une image sécurisée dans le bucket Supabase Storage `cms-media` :
 * - Vérifie la taille max (5 Mo), le MIME (si fourni) et les magic bytes (bloque .svg / exécutables).
 * - Renomme avec un slug sûr + timestamp + suffixe aléatoire.
 * - Retourne l'URL publique Supabase.
 */
export async function uploadMedia(
  buffer: Buffer,
  filename: string,
  contentType?: string
): Promise<UploadedMediaResult> {
  if (buffer.length === 0) {
    throw new Error("Fichier image vide.");
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new Error("Image trop volumineuse (maximum 5 Mo).");
  }

  if (contentType) {
    const cleanMime = contentType.split(";")[0].trim().toLowerCase();
    if (cleanMime && !ALLOWED_IMAGE_MIMES.has(cleanMime)) {
      throw new Error(
        "Type MIME non autorisé. Seuls JPG, PNG, WebP et AVIF sont acceptés (SVG bloqué)."
      );
    }
  }

  // Vérification stricte des magic bytes (bloque SVG, HTML, exécutables déguisés)
  const detected = detectSafeImageType(buffer);
  if (!detected) {
    throw new Error(
      "Format d'image non autorisé ou invalide. Seuls JPG, PNG, WebP et AVIF sont acceptés (SVG bloqué)."
    );
  }

  const baseName =
    path
      .basename(filename || "image", path.extname(filename || ""))
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9_-]/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase()
      .slice(0, 50) || "image";

  const randomSuffix = crypto.randomBytes(4).toString("hex");
  const safeName = `${baseName}-${Date.now()}-${randomSuffix}${detected.ext}`;

  if (!isValidMediaFilename(safeName)) {
    throw new Error("Nom de fichier image invalide.");
  }

  const admin = getSupabaseAdminClient();
  const { error: uploadErr } = await admin.storage
    .from(CMS_MEDIA_BUCKET)
    .upload(safeName, buffer, {
      contentType: detected.mime,
      cacheControl: "31536000",
      upsert: false,
    });

  if (uploadErr) {
    throw new Error(
      `Échec de l'upload dans Supabase Storage (${CMS_MEDIA_BUCKET}) : ${uploadErr.message}`
    );
  }

  const { data: pub } = admin.storage
    .from(CMS_MEDIA_BUCKET)
    .getPublicUrl(safeName);

  return {
    url: pub.publicUrl,
    filename: safeName,
    mime: detected.mime,
    size: buffer.length,
  };
}

function mapDraftRow(row: Record<string, unknown>): CmsDraft {
  return {
    id: String(row.id),
    scope: String(row.scope),
    data: cloneJsonObject(row.data),
    source: row.source === "mcp" ? "mcp" : "edit-ui",
    status:
      row.status === "published" || row.status === "rejected"
        ? row.status
        : "pending",
    createdAt: String(row.created_at ?? ""),
  };
}

/**
 * Liste les brouillons enregistrés dans `cms_drafts` (par défaut : `pending`).
 */
export async function listDrafts(
  status: DraftStatus | "all" = "pending"
): Promise<CmsDraft[]> {
  const admin = getSupabaseAdminClient();
  let query = admin
    .from(CMS_DRAFTS_TABLE)
    .select("id, scope, data, source, status, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (status !== "all") {
    query = query.eq("status", status);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(
      `Impossible de lister les brouillons dans Supabase : ${error.message}`
    );
  }

  return (data ?? []).map((row) => mapDraftRow(row as Record<string, unknown>));
}

/**
 * Crée un brouillon (`status = 'pending'`) dans `cms_drafts` sans modifier
 * le site en production.
 */
export async function createDraft(
  rawScope: string,
  data: Record<string, unknown>,
  source: ContentChangeSource
): Promise<CmsDraft> {
  const scope = normalizeScope(rawScope);
  if (!isValidScope(scope)) {
    throw new Error(`Scope non autorisé : "${rawScope}"`);
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Les données du brouillon doivent être un objet JSON.");
  }
  if (hasForbiddenKeys(data)) {
    throw new Error(
      "Clés JSON interdites détectées (protection prototype pollution)."
    );
  }
  const serializedBytes = Buffer.byteLength(JSON.stringify(data), "utf-8");
  if (serializedBytes > MAX_PAYLOAD_BYTES) {
    throw new Error("Brouillon trop volumineux (maximum 1 Mo).");
  }

  const admin = getSupabaseAdminClient();
  const { data: inserted, error } = await admin
    .from(CMS_DRAFTS_TABLE)
    .insert({
      scope,
      data,
      source,
      status: "pending",
    })
    .select("id, scope, data, source, status, created_at")
    .single();

  if (error || !inserted) {
    throw new Error(
      `Erreur lors de la création du brouillon pour "${scope}" : ${error?.message || "insertion échouée"}`
    );
  }

  return mapDraftRow(inserted as Record<string, unknown>);
}

/**
 * Publie un brouillon `pending` :
 * - Applique ses données sur `cms_content`
 * - Enregistre l'historique dans `cms_audit_log`
 * - Passe son statut à `published` dans `cms_drafts`
 * - Déclenche `revalidateTag('cms-content')`, `revalidateTag('cms:<scope>')` et `revalidatePath('/', 'layout')`
 */
export async function publishDraft(
  id: string
): Promise<{ published: true; id: string; scope: string }> {
  const cleanId = String(id || "").trim();
  if (!isValidUuid(cleanId)) {
    throw new Error("Identifiant de brouillon invalide (UUID attendu).");
  }

  const admin = getSupabaseAdminClient();
  const { data: draftRow, error: draftErr } = await admin
    .from(CMS_DRAFTS_TABLE)
    .select("id, scope, data, source, status, created_at")
    .eq("id", cleanId)
    .maybeSingle();

  if (draftErr) {
    throw new Error(
      `Erreur lors de la lecture du brouillon : ${draftErr.message}`
    );
  }
  if (!draftRow) {
    throw new Error(`Brouillon introuvable : ${cleanId}`);
  }

  const draft = mapDraftRow(draftRow as Record<string, unknown>);
  if (draft.status !== "pending") {
    throw new Error(
      `Ce brouillon ne peut pas être publié (statut actuel : ${draft.status}).`
    );
  }
  if (!isValidScope(draft.scope)) {
    throw new Error(`Scope non autorisé dans le brouillon : "${draft.scope}"`);
  }

  const { data: existingRow, error: readErr } = await admin
    .from(CMS_CONTENT_TABLE)
    .select("data")
    .eq("scope", draft.scope)
    .maybeSingle();

  if (readErr) {
    throw new Error(
      `Erreur lors de la lecture du scope "${draft.scope}" : ${readErr.message}`
    );
  }

  const previousData = cloneJsonObject(existingRow?.data);
  const nextData = applyDraftData(previousData, draft.data);

  const { error: auditErr } = await admin.from(CMS_AUDIT_LOG_TABLE).insert({
    scope: draft.scope,
    previous_data: previousData,
    new_data: nextData,
    source: draft.source,
  });

  if (auditErr) {
    throw new Error(
      `Erreur lors de l'enregistrement de l'audit : ${auditErr.message}`
    );
  }

  const { error: upsertErr } = await admin.from(CMS_CONTENT_TABLE).upsert(
    {
      scope: draft.scope,
      data: nextData,
      updated_at: new Date().toISOString(),
      updated_by: draft.source,
    },
    { onConflict: "scope" }
  );

  if (upsertErr) {
    throw new Error(
      `Erreur lors de la publication du scope "${draft.scope}" : ${upsertErr.message}`
    );
  }

  const { error: statusErr } = await admin
    .from(CMS_DRAFTS_TABLE)
    .update({ status: "published" })
    .eq("id", draft.id);

  if (statusErr) {
    throw new Error(
      `Contenu publié mais échec de mise à jour du statut du brouillon : ${statusErr.message}`
    );
  }

  revalidateTag(scopeCacheTag(draft.scope));
  revalidateTag(GLOBAL_CACHE_TAG);
  revalidatePath("/", "layout");

  return { published: true, id: draft.id, scope: draft.scope };
}

/**
 * Rejette un brouillon en attente (`status = 'rejected'`, sans suppression destructive).
 */
export async function deleteDraft(
  id: string
): Promise<{ rejected: true; id: string }> {
  const cleanId = String(id || "").trim();
  if (!isValidUuid(cleanId)) {
    throw new Error("Identifiant de brouillon invalide (UUID attendu).");
  }

  const admin = getSupabaseAdminClient();
  const { data: updated, error } = await admin
    .from(CMS_DRAFTS_TABLE)
    .update({ status: "rejected" })
    .eq("id", cleanId)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error(
      `Erreur lors du rejet du brouillon : ${error.message}`
    );
  }
  if (!updated) {
    throw new Error(
      `Brouillon en attente introuvable ou déjà traité : ${cleanId}`
    );
  }

  return { rejected: true, id: cleanId };
}
