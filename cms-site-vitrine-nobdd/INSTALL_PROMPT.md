# Prompt d'installation clé en main — `lfdev-cms-kit`

Copie-colle le prompt ci-dessous dans **Antigravity** ou **Cursor** à la racine d'un nouveau projet Next.js (App Router + Tailwind CSS) après avoir copié le dossier `lfdev-cms-kit/`.

---

```markdown
### Objectif
Installer notre mini-CMS autonome **`lfdev-cms`** depuis le dossier `lfdev-cms-kit/` sur ce projet Next.js (App Router / Tailwind CSS), **sans base de données** et **sans service tiers payant**, avec édition visuelle inline (`/edit`) et connecteur MCP sécurisé (`/api/mcp`).

### Étape 1 : Audit automatique du site cible (AVANT toute modification)
1. Lance `node lfdev-cms-kit/scripts/scan-containers.mjs` et inspecte les fichiers dans `src/app/**` et `src/components/**`.
2. Identifie **tous** les conteneurs et sections du site :
   - Header, Footer, Navigation (liens et CTA)
   - Hero, grilles/cartes de services ou fonctionnalités, chiffres clés, engagements
   - FAQ, témoignages, bandeaux CTA
   - Pages statiques (Accueil, À propos, Contact, Mentions légales, etc.)
   - Pages dynamiques ou listes répétitives (blog, catalogue, réalisations, etc.)
   - Toutes les images et métadonnées SEO (`title`, `description`)
3. **Affiche-moi d'abord l'inventaire complet des conteneurs et zones détectés** (et ce qui doit rester verrouillé) avant de modifier les fichiers.

### Étape 2 : Installation du cœur `lfdev-cms-kit/`
1. Vérifie que `lucide-react` est installé (`npm install lucide-react` si absent).
2. Copie le contenu de `lfdev-cms-kit/src/` dans `src/` du projet cible :
   - `src/lfdev-cms/**`
   - `src/app/edit/page.tsx`
   - `src/app/api/lfdev-cms/**`
   - `src/app/api/mcp/**`
   - `src/app/.well-known/**`
3. Ajoute les en-têtes de sécurité HTTP dans `next.config.*` (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`).
4. Ajoute `lfdev-cms-kit` dans `exclude` de `tsconfig.json` (ou supprime le dossier une fois copié).

### Étape 3 : Schéma `src/content/` sur mesure
1. Crée les fichiers JSON dans `src/content/` adaptés aux conteneurs **réellement détectés** (pas de schéma générique rigide), pré-remplis avec les **vrais textes et chemins d'images actuels** du site pour que le rendu visuel reste identique au pixel près.
2. Crée un fichier vide `src/content/mcp-drafts.json` contenant `{}` (zone de brouillon MCP compatible Vercel serverless).
3. Crée le helper typé `src/lib/content.ts` pour lire ces fichiers JSON côté serveur.

### Étape 4 : Verrouillage éditorial & SEO (logique type WordPress)
- **Ne jamais exposer à l'édition visuelle** : slugs/URLs de pages existantes, hiérarchie `H1`/`H2`/`H3`, classes CSS/Tailwind, composants interactifs/formulaires, schémas JSON-LD, prix numériques critiques (utiliser validation serveur si éditables).
- Utiliser **`allowFormatting={false}`** (défaut) sur les titres, boutons, badges, téléphones, emails et horaires ; réserver `allowFormatting` aux paragraphes éditoriaux.
- Renseigner `maxLength` et `required` sur les champs critiques pour éviter tout texte vide ou débordement responsive.

### Étape 5 : Branchement & vérifications
1. Wrappe `src/app/layout.tsx` avec `<EditorProvider initialEditMode={await isEditModeServer()}>` et `<EditorBar links={[...]} initialSite={...} initialNav={...} initialSeoPages={[...]} />`.
2. Branche `<EditableText>`, `<EditableImage>` (avec `altPath` / `position` / `zoom`) et `<EditableIcon>` sur chaque conteneur validé, sans altérer le design Tailwind CSS.
3. Génère `GUIDE_CLIENT.md` à partir de `lfdev-cms-kit/GUIDE_CLIENT_TEMPLATE.md` en remplaçant `[NOM_DU_SITE]` et `[URL_DU_SITE]` (nomenclature MCP exacte : **`[NOM_DU_SITE] - MCP`**).
4. Vérifie `npx tsc --noEmit` et `npm run build` (0 erreur).
```
