# Prompt d'installation clé en main — `FastAICMS`

Copie-colle le prompt ci-dessous dans **Antigravity** ou **Cursor** à la racine d'un nouveau projet Next.js (App Router + Tailwind CSS) après avoir copié le dossier `FastAICMS/`.

---

```markdown
### Objectif
Installer notre mini-CMS autonome **`FastAICMS`** depuis le dossier `FastAICMS/` sur ce projet Next.js (App Router / Tailwind CSS), **sans base de données** et **sans service tiers payant**, avec édition visuelle inline (`/edit`) et connecteur MCP sécurisé (`/api/mcp`).

### Étape 1 : Audit automatique du site cible (AVANT toute modification)
1. Lance `node FastAICMS/scripts/scan-containers.mjs`, `node FastAICMS/scripts/scan-shared-blocks.mjs` et `node FastAICMS/scripts/scan-chrome.mjs` (génère le `chromeConfig` exact selon les vrais champs du Header et du Footer du site), puis inspecte les fichiers dans `src/app/**` et `src/components/**`.
2. Identifie **tous** les conteneurs et sections du site :
   - Header, Footer, Navigation (liens et CTA)
   - Hero, grilles/cartes de services ou fonctionnalités, chiffres clés, engagements
   - FAQ, témoignages, bandeaux CTA
   - Pages statiques (Accueil, À propos, Contact, Mentions légales, etc.)
   - Pages dynamiques ou listes répétitives (blog, catalogue, réalisations, etc.)
   - Toutes les images et métadonnées SEO (`title`, `description`)
3. **Enchaîne directement les Étapes 2 à 5 sans attendre de validation ou de confirmation** (inutile de mettre en pause après l'inventaire ; tu résumeras simplement les conteneurs détectés dans ta réponse finale).

### Étape 2 : Installation du cœur `FastAICMS/`
1. Vérifie que `lucide-react` est installé (`npm install lucide-react` si absent).
2. Copie le contenu de `FastAICMS/src/` dans `src/` du projet cible :
   - `src/FastAICMS/**`
   - `src/app/edit/page.tsx`
   - `src/app/api/fastai-cms/**`
   - `src/app/api/mcp/**`
   - `src/app/.well-known/**`
   - Copie aussi `FastAICMS/.github/workflows/update-fastaicms.yml` dans `.github/workflows/update-fastaicms.yml` à la racine du projet pour activer les mises à jour hebdomadaires automatiques (vérifiées par `tsc` + `build` avant tout push).
3. Ajoute les en-têtes de sécurité HTTP dans `next.config.*` (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`).
4. Ajoute `FastAICMS` dans `exclude` de `tsconfig.json` (ou supprime le dossier une fois copié).
5. **OBLIGATOIRE (Tailwind v3)** : ajoute `"./src/FastAICMS/**/*.{js,ts,jsx,tsx,mdx}"` dans le tableau `content` de `tailwind.config.*` afin que toutes les classes des modales, scroll interne (`max-h-[90vh]`), z-index et couleurs soient bien générées.

### Étape 3 : Schéma `src/content/` sur mesure
1. Crée les fichiers JSON dans `src/content/` adaptés aux conteneurs **réellement détectés** (pas de schéma générique rigide), pré-remplis avec les **vrais textes et chemins d'images actuels** du site pour que le rendu visuel reste identique au pixel près.
2. Crée un fichier vide `src/content/mcp-drafts.json` contenant `{}` (zone de brouillon MCP compatible Vercel serverless).
3. Crée le helper typé `src/lib/content.ts` pour lire ces fichiers JSON côté serveur.

### Étape 4 : Verrouillage éditorial & SEO (logique type WordPress)
- **Ne jamais exposer à l'édition visuelle** : slugs/URLs de pages existantes, hiérarchie `H1`/`H2`/`H3`, classes CSS/Tailwind, composants interactifs/formulaires, schémas JSON-LD, prix numériques critiques (utiliser validation serveur si éditables).
- Utiliser **`allowFormatting={false}`** (défaut) sur les titres, boutons, badges, téléphones, emails et horaires ; réserver `allowFormatting` aux paragraphes éditoriaux.
- Renseigner `maxLength` et `required` sur les champs critiques pour éviter tout texte vide ou débordement responsive.

### Étape 5 : Branchement & vérifications
1. Wrappe `src/app/layout.tsx` avec `<EditorProvider initialEditMode={await isEditModeServer()}>` et `<EditorBar links={[...]} initialSite={...} initialNav={...} chromeConfig={...} initialSeoPages={[...]} />` (en utilisant la sortie de `scan-chrome.mjs` pour n'afficher **que** les vrais champs du Header/Footer du site). Utilise `useLiveContentValue` dans les composants client Header/Footer afin que les changements de liens, logo ou coordonnées apparaissent en direct dès le brouillon.
2. **Rends toutes les pages et composants éditoriaux éditables dès cette installation (ne le laisse pas en « optionnel »)** : branche `<EditableText>`, `<EditableImage>` (avec `altPath` / `position` / `zoom`) et `<EditableIcon>` sur **chaque** page et conteneur validé (y compris les sections marketing dans les composants secondaires), sans altérer le design Tailwind CSS.
   - **Conserve la couleur bleue par défaut de l'éditeur** (`EditorBar.tsx`, `/edit`, et modales associées) : ne modifie pas les couleurs de l'interface d'administration.
   - **Si une page `/blog` est détectée** : passe `initialArticles` (et `initialCategories` / `blogFile`) à `<EditorBar>` pour activer le menu dédié **« Gérer le blog »** (`BlogEditorModal.tsx` : édition du titre, du slug, et des catégories). Active l'édition visuelle **uniquement sur la page de l'article unique** (`/blog/[slug]`) : le contenu de l'article avec `<EditableText allowFormatting allowBlockHtml />` et **toutes** les images de l'article avec `<EditableImage>` (`position` / `positionPath`, `zoom` / `zoomPath` pour Repositionner / Bibliothèque / Changer l'image) ; garde le titre et la catégorie gérés dans « Gérer le blog ». Utilise `<ArticleDraftImage>` sur les cartes de la liste `/blog` pour refléter les brouillons d'images.
3. Génère `GUIDE_CLIENT.md` à partir de `FastAICMS/GUIDE_CLIENT_TEMPLATE.md` en remplaçant `[NOM_DU_SITE]` et `[URL_DU_SITE]` (nomenclature MCP exacte : **`[NOM_DU_SITE] - MCP`**).
4. Vérifie `npx tsc --noEmit` et `npm run build` (0 erreur).
5. **Génère un fichier `.env` prêt à l'emploi** (en vérifiant que `.env` et `.env.local` sont bien ajoutés dans `.gitignore` pour ne jamais être commités sur GitHub) :
   - Génère automatiquement les clés secrètes via le CLI `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` (relancé une fois par secret) pour `EDITOR_SECRET`, `MCP_API_KEY` et `MCP_OAUTH_CLIENT_SECRET`.
   - Pré-remplis `EDITOR_PASSWORD` avec un mot de passe fort généré (20+ caractères : majuscules, minuscules, chiffres et caractères spéciaux), `SITE_NAME`, `MCP_OAUTH_CLIENT_ID` (`fastai-cms-mcp`), `GITHUB_BRANCH` (`main`), et laisse des placeholders clairs pour `GITHUB_TOKEN`, `GITHUB_OWNER` et `GITHUB_REPO`.
6. **Diagnostic rapide avant de conclure** : vérifie et affiche clairement en français simple :
   - Que `/edit` se compile et s'ouvre correctement sans erreur.
   - Quelles variables du fichier `.env` sont **prêtes** et lesquelles sont encore **vides / à compléter** (ex. `GITHUB_TOKEN`, `GITHUB_OWNER`, `GITHUB_REPO`).
7. Dans ta **réponse finale** (directement dans la discussion, **en français simple sans jargon technique**), guide l'utilisateur pas à pas :
   - Indique que le fichier `.env` (ignoré par `.gitignore`) est prêt avec les clés déjà générées.
   - **Publier le code sur GitHub (obligatoire pour éviter une erreur 404 sur `/edit`)** :
     Lance ces 3 commandes l'une après l'autre dans le terminal :
     1. `git add .`
     2. `git commit -m "Install FastAICMS"`
     3. `git push`
   - **Ajout sur Vercel (`vercel.com → ton projet → Environment Variables`)** : ajoute les variables une par une en choisissant le bon **Type** *(ne pas glisser-déposer tout le `.env` d'un coup car Vercel met tout en `Config`)*, clique sur **Save**, puis redéploie (**Deployments → ⋮ → Redeploy**) :
     - **D'abord, sélectionner le type `Secret`** (sensibles, serveur uniquement) :
       - **`EDITOR_PASSWORD`** : c'est le **mot de passe de connexion principal au mode Édition du CMS (`/edit`)** — il peut le changer librement par celui de son choix (min. 16 car. en prod : majuscules, minuscules, chiffres et caractères spéciaux).
       - `EDITOR_SECRET` : min. 32 car. (hexadécimal **sans caractères spéciaux**, déjà généré dans `.env`)
       - `MCP_API_KEY` : min. 24 car. (alphanumérique / hex **sans caractères spéciaux**, déjà généré dans `.env`)
       - `MCP_OAUTH_CLIENT_SECRET` *(optionnel)* : min. 32 car. (alphanumérique / hex **sans caractères spéciaux**, déjà généré dans `.env`)
       - `GITHUB_TOKEN` : sur le compte GitHub propriétaire du dépôt → **GitHub → Profil → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token → Expiration : 1 year → Only select repositories** *(ce dépôt)* → **Contents : Read and write**
     - **Ensuite, sélectionner le type `Config`** (non sensibles) :
       - `SITE_NAME` : nom affiché du site (utilisé pour `[SITE_NAME] - MCP`)
       - `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_BRANCH`
       - `MCP_OAUTH_CLIENT_ID` *(optionnel)* : sans espaces ni caractères spéciaux (ex. `fastai-cms-mcp`)
   - Rappelle la commande compatible Windows / macOS / Linux s'il souhaite regénérer des clés : `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
   - **Guide de première connexion** (3 étapes) :
     1. Une fois le site redéployé sur Vercel, va sur `https://ton-site.com/edit`
     2. Saisis ton mot de passe `EDITOR_PASSWORD`
     3. Clique sur un texte ou une image pour le modifier, puis clique sur **Publier** (et si une clé manque, un message d'erreur clair indiquera laquelle ajouter sur Vercel).
```
