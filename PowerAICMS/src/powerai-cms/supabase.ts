import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const CMS_CONTENT_TABLE = "cms_content";
export const CMS_AUDIT_LOG_TABLE = "cms_audit_log";
export const CMS_DRAFTS_TABLE = "cms_drafts";
export const CMS_MEDIA_BUCKET = "cms-media";

let publicClient: SupabaseClient | null = null;
let adminClient: SupabaseClient | null = null;

function getSupabaseUrl(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
  if (!url) {
    throw new Error(
      "Variable NEXT_PUBLIC_SUPABASE_URL manquante. Copiez PowerAICMS/env.example vers .env.local et renseignez vos identifiants Supabase."
    );
  }
  return url;
}

export function isSupabasePublicConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
  );
}

export function isSupabaseAdminConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

/**
 * Client Supabase public (lecture seule via RLS sur `cms_content`).
 * Utilisé côté serveur pour charger les contenus publiés.
 */
export function getSupabasePublicClient(): SupabaseClient {
  if (publicClient) return publicClient;

  const url = getSupabaseUrl();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "";
  if (!anonKey) {
    throw new Error(
      "Variable NEXT_PUBLIC_SUPABASE_ANON_KEY manquante. Copiez PowerAICMS/env.example vers .env.local et renseignez vos clés Supabase."
    );
  }

  publicClient = createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  return publicClient;
}

/**
 * Client Supabase admin (serveur uniquement — protégé par `import "server-only"`).
 * Utilise `SUPABASE_SERVICE_ROLE_KEY` pour les sauvegardes, uploads Storage et audit logs.
 * Ne JAMAIS exposer cette clé ou ce client côté navigateur.
 */
export function getSupabaseAdminClient(): SupabaseClient {
  if (adminClient) return adminClient;

  const url = getSupabaseUrl();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";
  if (!serviceRoleKey) {
    throw new Error(
      "Variable SUPABASE_SERVICE_ROLE_KEY non configurée. Consultez PowerAICMS/env.example et renseignez cette clé serveur dans .env.local (ou Vercel Environment Variables)."
    );
  }

  adminClient = createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  return adminClient;
}
