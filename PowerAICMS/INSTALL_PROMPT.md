# Prompt d'installation clé en main — `PowerAICMS`

Copie-colle le prompt ci-dessous dans **Antigravity** ou **Cursor** à la racine d'un projet **Next.js (App Router + Tailwind CSS) + Supabase** après avoir copié le dossier `PowerAICMS/`.

---

```markdown
### Objectif
Installer notre kit CMS autonome **`PowerAICMS`** depuis le dossier `PowerAICMS/` sur ce projet **Next.js (App Router / Tailwind CSS) + Supabase (Postgres + Storage + RLS)** hébergé sur **Vercel**, avec édition visuelle inline (`/edit`), mise à jour instantanée (`revalidateTag` / `revalidatePath`) et connecteur MCP sécurisé (`/api/mcp`).

### Étape 1 : Audit automatique du site cible (AVANT toute modification)
1. Lance `node PowerAICMS/scripts/scan-containers.mjs` et inspecte les fichiers dans `src/app/**` et `src/components/**`.
2. Identifie **tous** les conteneurs et sections du site :
   - Header, Footer, Navigation (liens et CTA)
   - Hero, grilles/cartes de services ou produits, chiffres clés, engagements
   - FAQ, témoignages, bandeaux CTA
   - Pages statiques (Accueil, À propos, Contact, Mentions légales, etc.)
   - Pages dynamiques ou collections métier (catalogue, e-commerce, blog, réalisations, etc.)
   - Toutes les images et métadonnées SEO (`title`, `description`)
   - La **couleur principale (brand/accent)** du site (via `tailwind.config.*`, variables CSS ou classes dominantes)
3. **Enchaîne directement les Étapes 2 à 5 sans attendre de validation ou de confirmation** (inutile de mettre en pause après l'inventaire ; tu résumeras simplement les conteneurs détectés dans ta réponse finale).

### Étape 2 : Installation du cœur `PowerAICMS/`
1. Installe les dépendances requises si absentes :
   ```bash
   npm install @supabase/supabase-js server-only zod lucide-react
   ```
2. Copie le contenu de `PowerAICMS/src/` dans `src/` du projet cible :
   - `src/powerai-cms/**` (`supabase.ts`, `validation.ts`, `storage.ts`, `auth.ts`, `security.ts`, `components/**`)
   - `src/app/edit/page.tsx`
   - `src/app/api/powerai-cms/**` (`auth`, `drafts`, `media`, `save`, `upload`)
   - `src/app/api/mcp/**` (`route.ts`, `authorize`, `register`, `token`)
   - `src/app/.well-known/**`
   - Copie également `PowerAICMS/.github/workflows/update-poweraicms.yml` dans `.github/workflows/update-poweraicms.yml` si le projet souhaite recevoir les mises à jour automatiques.
3. Configure `next.config.*` :
   - Ajoute les en-têtes HTTP de sécurité (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`).
   - Autorise le domaine Supabase Storage (`*.supabase.co`) dans `images.remotePatterns` si `next/image` est utilisé.
4. Ajoute `"PowerAICMS"` dans `exclude` de `tsconfig.json` (ou supprime le dossier kit une fois copié).

### Étape 3 : Schéma Supabase & Seed initial (`supabase/seed.sql`)
1. Copie `PowerAICMS/supabase/schema.sql` dans `supabase/schema.sql` (crée `cms_content`, `cms_audit_log`, **`cms_drafts`**, **`cms_login_attempts`** pour le rate limiting persistant anti brute-force, et le bucket `cms-media` avec RLS). Adapte `PowerAICMS/supabase/optional-ecommerce.sql` si le site dispose de données métier/e-commerce.
2. Génère `supabase/seed.sql` contenant les requêtes `INSERT INTO public.cms_content (scope, data, updated_by) ... ON CONFLICT (scope) DO NOTHING;` pré-remplies avec **les vrais textes, titres, descriptions SEO et URLs d'images actuels du site** afin que le rendu initial soit identique au pixel près.
3. Crée un helper serveur typé `src/lib/content.ts` qui lit chaque scope via `getContentOrFallback(scope, defaultData)` depuis `@/powerai-cms/storage` (avec cache Next.js taggé `cms:${scope}` et `cms-content`).

### Étape 4 : Verrouillage éditorial & SEO
- **Ne jamais exposer à l'édition visuelle** : slugs/URLs de pages, hiérarchie `H1`/`H2`/`H3`, classes CSS/Tailwind, logique métier/formulaires, JSON-LD, clés Supabase.
- `<EditableText>` est **strictement en texte brut** (zéro `dangerouslySetInnerHTML`). Renseigne `label`, `maxLength` et `required` sur les champs critiques.
- Brancher `<EditableImage>` (avec `scope`, `path`, `altPath`, `position`, `zoom`) pour permettre l'upload direct dans Supabase Storage (`cms-media`), la bibliothèque médias et l'édition du `alt`.

### Étape 5 : Branchement UI & vérifications finales
1. Wrappe `src/app/layout.tsx` avec `<EditorProvider initialEditMode={await isEditModeServer()}>` et `<EditorBar links={[...]} initialSite={...} initialNav={...} initialSeoPages={[...]} />`. Utilise `useLiveContentValue` dans Header/Footer pour refléter les changements en direct.
2. Branche `<EditableText>`, `<EditableImage>` et `<EditableIcon>` sur **toutes** les pages et sections validées sans casser le design Tailwind ni le SEO technique. Adapte la couleur d'accent de `EditorBar.tsx` et `/edit/page.tsx` à la couleur principale du site (ou conserve le bleu par défaut si aucune couleur dominante n'est détectée).
3. Génère `GUIDE_CLIENT.md` à partir de `PowerAICMS/GUIDE_CLIENT_TEMPLATE.md` en remplaçant `[NOM_DU_SITE]` et `[URL_DU_SITE]` (nomenclature MCP exacte : **`[NOM_DU_SITE] - MCP`**).
4. Exécute :
   - `npx tsc --noEmit` (0 erreur)
   - `npm run build` (0 erreur)
   - Un **mini-audit sécurité** vérifiant :
     1. RLS activée sur `cms_content`, `cms_audit_log`, `cms_drafts` et `cms_login_attempts`, zéro écriture pour `anon` (et zéro lecture publique sur `cms_audit_log` / `cms_drafts` / `cms_login_attempts`).
     2. Aucun import de `SUPABASE_SERVICE_ROLE_KEY` ou `@/powerai-cms/supabase` dans un composant `"use client"`.
     3. Zéro `dangerouslySetInnerHTML` dans `EditableText.tsx`.
     4. Protection anti-bot **Proof-of-Work SHA-256** (ou Cloudflare Turnstile si configuré) + rate limiting persistant (`cms_login_attempts`) + CSRF `Origin`/`Host` actifs sur `/api/powerai-cms/auth`.
     5. Protection SSRF + magic bytes + blocage `.svg` actifs sur `/api/powerai-cms/upload` et `/api/mcp`.
5. **Génère un fichier `.env` prêt à l'emploi** (en vérifiant que `.env` et `.env.local` sont bien ajoutés dans `.gitignore` pour ne jamais être commités sur GitHub) :
   - Génère automatiquement les clés secrètes via le CLI `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` (relancé une fois par secret) pour `EDITOR_SECRET`, `MCP_API_KEY` et (si utilisé) `MCP_OAUTH_CLIENT_SECRET`.
   - Pré-remplis `EDITOR_PASSWORD` avec un mot de passe fort généré (20+ caractères : majuscules, minuscules, chiffres et caractères spéciaux), `SITE_NAME`, et laisse des placeholders clairs (avec les commentaires d'aide) pour les clés Supabase (`sb_publishable_...` pour `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `sb_secret_...` / `service_role` pour `SUPABASE_SERVICE_ROLE_KEY`). Laisse **Turnstile commenté / optionnel** (l'anti-bot Proof-of-Work SHA-256 local fonctionne automatiquement sans compte Cloudflare).
6. **Diagnostic rapide avant de conclure** : vérifie et affiche clairement en français simple :
   - Que `/edit` se compile et s'ouvre correctement sans erreur.
   - Quelles variables du fichier `.env` sont **prêtes** et lesquelles sont encore **vides / à compléter** (ex. clés Supabase).
7. Dans ta **réponse finale** (**en français simple sans jargon technique**), guide l'utilisateur pas à pas :
   - **Supabase** : va sur **supabase.com → ton projet → SQL Editor → New query**, colle le contenu de `supabase/schema.sql` et clique sur **Run**, puis fais pareil avec `supabase/seed.sql`.
   - **Où trouver les clés Supabase** :
     - `NEXT_PUBLIC_SUPABASE_URL` : sur le tableau de bord principal → **Project Overview → Copy → Project URL**.
     - `NEXT_PUBLIC_SUPABASE_ANON_KEY` : dans **Project Settings → API Keys** → **Publishable key** *(commence par `sb_publishable_...`)*.
     - `SUPABASE_SERVICE_ROLE_KEY` *(serveur uniquement)* : dans **Project Settings → API Keys → Secret keys** → copier celle de **`default`** ou en créer une *(commence par `sb_secret_...`)*.
   - **Astuce Vercel (gain de temps)** : indique que le fichier `.env` (ignoré par `.gitignore`) est prêt — il n'a plus qu'à compléter les variables Supabase, puis **copier tout le contenu de `.env` d'un seul coup** et le coller dans **vercel.com → ton projet → Settings → Environment Variables**, cliquer sur **Save** et redéployer (**Deployments → ⋮ → Redeploy**) :
     - `SITE_NAME`
     - `NEXT_PUBLIC_SUPABASE_URL`
     - `NEXT_PUBLIC_SUPABASE_ANON_KEY` *(Publishable key, commence par `sb_publishable_`)*
     - `SUPABASE_SERVICE_ROLE_KEY` *(Secret key / `service_role`, serveur uniquement)*
     - `EDITOR_PASSWORD` : **mot de passe de connexion principal au mode Édition du CMS (`/edit`)** — il peut le changer librement (min. 16 car. en prod)
     - `EDITOR_SECRET` *(min. 32 car. hex, déjà généré dans `.env`)*
     - `MCP_API_KEY` *(min. 24 car. alphanumérique / hex, déjà généré dans `.env`)*
     - `NEXT_PUBLIC_TURNSTILE_SITE_KEY` & `TURNSTILE_SECRET_KEY` *(optionnel — seulement si le client utilise déjà Cloudflare ; sinon l'anti-bot SHA-256 intégré est actif)*
   - La commande s'il souhaite regénérer des clés aléatoires : `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
   - **Guide de première connexion** (3 étapes) :
     1. Une fois le site redéployé sur Vercel, va sur `https://ton-site.com/edit`
     2. Saisis ton mot de passe `EDITOR_PASSWORD`
     3. Clique sur un texte ou une image pour le modifier, puis clique sur **Publier** (et si une clé manque, un message d'erreur clair indiquera laquelle ajouter sur Vercel).
```
