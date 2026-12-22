# Prompt d'installation clé en main — `PowerAICMS`

Copie-colle le prompt ci-dessous dans **Antigravity** ou **Cursor** à la racine d'un projet **Next.js (App Router + Tailwind CSS) + Supabase** après avoir copié le dossier `PowerAICMS/`.

---

```markdown
### Objectif
Installer notre kit CMS autonome **`PowerAICMS`** depuis le dossier `PowerAICMS/` sur ce projet **Next.js (App Router / Tailwind CSS) + Supabase (Postgres + Storage + RLS)** hébergé sur **Vercel**, en **UN SEUL PASS COMPLET** : **toutes** les pages publiques et **toutes** leurs sections (y compris les blocs partagés / synchronisés) doivent être réellement éditables dans `/edit` **avec persistance Supabase SSR**, mise à jour instantanée (`revalidateTag` / `revalidatePath`) et connecteur MCP sécurisé (`/api/mcp`).

> **Important** : l'utilisateur ne doit **jamais** avoir à redemander section par section de rendre une page éditable. Détecte tout, branche tout, seed tout, et valide avec `scan-unwired.mjs` avant de répondre.

### Étape 1 : Audit automatique du site cible (AVANT toute modification)
1. Détecte la racine Next.js (`src/`, `frontend/src/`, `web/src/`, etc.) et lance :
   - `node PowerAICMS/scripts/scan-containers.mjs`
   - `node PowerAICMS/scripts/scan-shared-blocks.mjs`
   - `node PowerAICMS/scripts/scan-chrome.mjs` (génère le `chromeConfig` exact selon les vrais champs du Header et du Footer du site : ex. pas de téléphone sur un SaaS, bouton CTA / Mon compte affichés à la place)
2. Inspecte **tous** les fichiers dans `<SRC>/app/**` et `<SRC>/components/**` pour dresser l'inventaire complet :
   - Header, Footer, Navigation (liens et CTA)
   - **Blocs partagés / synchronisés** (type modèles globaux Elementor : `Hero`, `ProblemSolution`, `HowItWorks`, `FAQSection`, bandeaux, templates de landing pages, etc.)
   - Toutes les pages publiques (Accueil, pages métiers/services, À propos, Contact, Mentions légales, blog, etc.)
   - Tous les textes (badges, H1/H2/H3, paragraphes, listes, chiffres clés, cartes, questions/réponses FAQ, boutons/CTA marketing non liés au paiement), **toutes** les images (`<img>` / `<Image>`) et métadonnées SEO (`title`, `description`)
3. **Enchaîne directement les Étapes 2 à 5 sans attendre de validation ou de confirmation** (tu résumeras les conteneurs et blocs partagés détectés dans ta réponse finale).

### Étape 2 : Installation du cœur `PowerAICMS/`
1. Installe les dépendances requises si absentes (dans le dossier contenant `package.json`) :
   ```bash
   npm install @supabase/supabase-js server-only zod lucide-react
   ```
2. Copie le contenu de `PowerAICMS/src/` dans `<SRC>/` du projet cible :
   - `<SRC>/powerai-cms/**` (`supabase.ts`, `validation.ts`, `storage.ts`, `auth.ts`, `security.ts`, `components/**`)
   - `<SRC>/app/edit/page.tsx`
   - `<SRC>/app/api/powerai-cms/**` (`auth`, `drafts`, `media`, `save`, `upload`)
   - `<SRC>/app/api/mcp/**` (`route.ts`, `authorize`, `register`, `token`)
   - `<SRC>/app/.well-known/**`
   - Copie également `PowerAICMS/.github/workflows/update-poweraicms.yml` dans `.github/workflows/update-poweraicms.yml`.
3. Configure `next.config.*` :
   - Ajoute les en-têtes HTTP de sécurité (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`).
   - Autorise le domaine Supabase Storage (`*.supabase.co`) dans `images.remotePatterns`.
4. Ajoute `"PowerAICMS"` dans `exclude` de `tsconfig.json` (s'il est dans le même dossier que `tsconfig.json`).
5. **OBLIGATOIRE (Tailwind v3)** : ajoute `"./src/powerai-cms/**/*.{js,ts,jsx,tsx,mdx}"` dans le tableau `content` de `tailwind.config.*` afin que toutes les classes des modales, scroll interne (`max-h-[90vh]`), z-index et couleurs (`text-red-500`, `bg-[#2ca5da]`, etc.) soient bien générées.

### Étape 3 : Schéma Supabase, Seed complet & Persistance SSR
1. Copie `PowerAICMS/supabase/schema.sql` dans `supabase/schema.sql` (crée `cms_content`, `cms_audit_log`, `cms_drafts`, `cms_login_attempts` et le bucket `cms-media` avec RLS).
2. Génère `supabase/seed.sql` contenant **un `INSERT INTO public.cms_content (scope, data, updated_by) ... ON CONFLICT (scope) DO NOTHING;` pour CHAQUE scope** : `siteSettings`, `navigation`, `home`, **toutes les autres pages publiques** et leurs sections (titres, sous-titres, badges, stats, cartes, problèmes/solutions, étapes, FAQ, boutons/CTA marketing, images, SEO).
3. Crée un helper serveur typé `<SRC>/lib/content.ts` qui lit **CHAQUE** scope via `getContentOrFallback(scope, defaultData)` depuis `@/powerai-cms/storage` (avec fusion profonde pour les objets/tableaux imbriqués).
   - **Règle critique de persistance** : **chaque** page publique (y compris celles qui réutilisent un template partagé comme `VerticalLandingPage`) doit charger ses données depuis Supabase côté serveur via `@/lib/content` et les passer au template. **Ne jamais** laisser une page passer uniquement une constante statique codée en dur en prop, sinon les modifications publiées dans `/edit` disparaissent au rafraîchissement !

### Étape 4 : Règles éditoriales, UI & Verrouillage strict
- **Seule liste de choses INTERDITES à l'édition visuelle** :
  - Slugs / URLs de pages
  - Hiérarchie sémantique `H1` / `H2` / `H3`
  - Classes CSS / Tailwind
  - Logique métier, formulaires, authentification
  - JSON-LD et clés Supabase
  - **Prix et boutons d'achat / paiement liés à un produit sur le site, dans Supabase ou via Stripe** (ex: `PricingTable`, checkout)
- **TOUT le reste DOIT être éditable dans `/edit` dès cette installation** :
  - Header & Footer (`useLiveContentValue`), Hero, badges, chiffres clés, cartes, images (`<EditableImage>` avec `scope`, `path`, `altPath`, `position`, `zoom`), icônes (`<EditableIcon>` avec 40 icônes Lucide courants + bouton **Charger toute la bibliothèque**)
  - Sections partagées (`ProblemSolution`, `HowItWorks`, `FAQSection`, témoignages, bandeaux, etc.) en passant une prop `scope` depuis chaque page parente et en branchant `<EditableText>` sur **chaque** titre, sous-titre, paragraphe, point de liste, question/réponse FAQ et bouton/CTA marketing (hors boutons d'achat).
- `<EditableText>` est **strictement en texte brut** (zéro `dangerouslySetInnerHTML`), **sans badge flottant au survol** (uniquement un contour bleu discret au survol/focus).
- **Couleurs du CMS** : conserve la **couleur bleue par défaut** de `EditorBar.tsx` et `/edit/page.tsx` (ne pas modifier leurs couleurs sauf demande explicite).

### Étape 5 : Branchement UI & Portes de vérification obligatoires
1. Wrappe `<SRC>/app/layout.tsx` avec `<EditorProvider initialEditMode={await isEditModeServer()}>` et `<EditorBar links={[...]} initialSite={...} initialNav={...} chromeConfig={...} initialSeoPages={[...]} />` (en utilisant la sortie de `scan-chrome.mjs` pour n'afficher **que** les vrais champs du Header/Footer du site).
2. Exécute **toutes** ces vérifications jusqu'à **0 erreur / 0 avertissement bloquant** :
   - `node PowerAICMS/scripts/scan-unwired.mjs` (corrige **tous** les fichiers signalés : page sans chargement SSR Supabase, titres H1-H3 sans `<EditableText>`, images sans `<EditableImage>`, badge flottant présent)
   - `npx tsc --noEmit` (0 erreur)
   - `npm run build` (0 erreur)
   - **Mini-audit sécurité** :
     1. RLS activée sur `cms_content`, `cms_audit_log`, `cms_drafts` et `cms_login_attempts`, zéro écriture `anon`, zéro lecture publique sur `cms_audit_log` / `cms_drafts` / `cms_login_attempts`.
     2. Aucun import de `SUPABASE_SERVICE_ROLE_KEY` ou `@/powerai-cms/supabase` dans un composant `"use client"`.
     3. Zéro `dangerouslySetInnerHTML` dans `EditableText.tsx`.
     4. Protection anti-bot **Proof-of-Work SHA-256** + rate limiting persistant (`cms_login_attempts`) + CSRF `Origin`/`Host` actifs sur `/api/powerai-cms/auth`.
     5. Protection SSRF + magic bytes + blocage `.svg` actifs sur `/api/powerai-cms/upload` et `/api/mcp`.
3. **Génère un fichier `.env` prêt à l'emploi** (dans le dossier Next.js, vérifié dans `.gitignore`) :
   - Génère automatiquement des secrets aléatoires via `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` (relancé une fois par secret) pour `EDITOR_SECRET`, `MCP_API_KEY` et **`MCP_OAUTH_CLIENT_SECRET`**.
   - Pré-remplis `EDITOR_PASSWORD` (20+ caractères forts), `SITE_NAME`, **`MCP_OAUTH_CLIENT_ID`** (`powerai-cms-mcp`), **`MCP_ALLOW_DIRECT_PUBLISH=false`** (avec commentaire expliquant que laisser à `false` oblige la validation manuelle sur `/edit` avant publication — sinon chaque modification de l'IA via MCP est publiée directement en ligne sans relecture), et laisse des placeholders clairs pour `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (`sb_publishable_...`) et `SUPABASE_SERVICE_ROLE_KEY` (`sb_secret_...`).
4. Génère `GUIDE_CLIENT.md` à partir de `PowerAICMS/GUIDE_CLIENT_TEMPLATE.md` si présent.
5. Dans ta **réponse finale** (**en français simple sans jargon technique**) :
   - Liste toutes les **pages rendues éditables** (avec leurs scopes Supabase) et les **blocs partagés détectés**
   - Confirme les **zones volontairement verrouillées** (prix et boutons d'achat Stripe/Supabase, URLs, SEO technique)
   - Indique quelles variables du fichier `.env` sont **prêtes** et lesquelles sont **à compléter** (Supabase)
   - Donne les étapes **Supabase** (`schema.sql` puis `seed.sql`), l'astuce **Vercel** (copier-coller tout le contenu de `.env` → Save → Redeploy), les **commandes `git`** pour déployer `/edit` sur Vercel, et la **première connexion** (`/edit` + `EDITOR_PASSWORD` → cliquer → **Publier**).
```
