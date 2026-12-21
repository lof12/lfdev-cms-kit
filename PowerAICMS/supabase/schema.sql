-- ============================================================================
-- PowerAICMS — Schéma Supabase (Postgres + Storage + Row Level Security)
-- Script idempotent : peut être exécuté plusieurs fois dans le SQL Editor.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. Table cms_content : contenus éditoriaux JSONB par scope
--    Exemples de scopes : 'siteSettings', 'navigation', 'home', 'about',
--    'services/plomberie', 'articles'
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cms_content (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL UNIQUE,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text NOT NULL DEFAULT 'edit-ui'
    CHECK (updated_by IN ('edit-ui', 'mcp', 'seed'))
);

CREATE OR REPLACE FUNCTION public.powerai_cms_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cms_content_updated_at ON public.cms_content;
CREATE TRIGGER trg_cms_content_updated_at
  BEFORE UPDATE ON public.cms_content
  FOR EACH ROW
  EXECUTE FUNCTION public.powerai_cms_touch_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Table cms_audit_log : historique / traçabilité des modifications
--    Permet de suivre qui a modifié quoi et de restaurer un état précédent.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cms_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL,
  previous_data jsonb,
  new_data jsonb NOT NULL,
  source text NOT NULL
    CHECK (source IN ('edit-ui', 'mcp', 'seed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cms_audit_log_scope_created_at
  ON public.cms_audit_log (scope, created_at DESC);

-- ----------------------------------------------------------------------------
-- 3. Table cms_drafts : brouillons en attente de validation avant publication
--    Utile pour relire les propositions IA (MCP) ou sauvegarder un brouillon
--    serveur depuis /edit avant qu'il ne soit visible en production.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cms_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  source text NOT NULL
    CHECK (source IN ('edit-ui', 'mcp')),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'published', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cms_drafts_status_created_at
  ON public.cms_drafts (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cms_drafts_scope_status
  ON public.cms_drafts (scope, status);

-- ----------------------------------------------------------------------------
-- 4. Table cms_login_attempts : rate limiting persistant anti brute-force
--    (remplace Upstash Redis sur Vercel serverless sans compte tiers)
--    Stocke uniquement le hash SHA-256 de l'IP, accès service_role uniquement.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cms_login_attempts (
  ip_hash text PRIMARY KEY,
  attempts integer NOT NULL DEFAULT 1,
  reset_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 5. Row Level Security (RLS)
--    - Activée sur toutes les tables CMS.
--    - Lecture publique (SELECT) autorisée sur cms_content pour le front Next.js.
--    - Aucune écriture (INSERT / UPDATE / DELETE) autorisée pour anon/authenticated :
--      toutes les mutations passent exclusivement par les routes API serveur
--      sécurisées utilisant SUPABASE_SERVICE_ROLE_KEY.
--    - cms_audit_log, cms_drafts & cms_login_attempts : service_role uniquement.
-- ----------------------------------------------------------------------------
ALTER TABLE public.cms_content ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_login_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "powerai_cms_content_public_read" ON public.cms_content;
CREATE POLICY "powerai_cms_content_public_read"
  ON public.cms_content
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- Révoque explicitement tout droit d'écriture direct aux rôles publics
REVOKE INSERT, UPDATE, DELETE ON public.cms_content FROM anon, authenticated;
REVOKE ALL ON public.cms_audit_log FROM anon, authenticated;
REVOKE ALL ON public.cms_drafts FROM anon, authenticated;
REVOKE ALL ON public.cms_login_attempts FROM anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6. Bucket Storage `cms-media`
--    - Public en lecture seule (affichage des images sur le site).
--    - Upload / modification / suppression strictement réservés au service_role.
--    - Limite 5 Mo et types MIME stricts (JPG, PNG, WebP, AVIF — SVG bloqué).
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'cms-media',
  'cms-media',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/avif']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "powerai_cms_media_public_read" ON storage.objects;
CREATE POLICY "powerai_cms_media_public_read"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'cms-media');
