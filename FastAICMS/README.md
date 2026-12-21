# `FastAICMS`

Mini-CMS **100 % auto-hébergé, gratuit, sans base de données et sans service tiers** pour **Next.js (App Router) / React / Tailwind CSS**, hébergé sur **GitHub + Vercel**.

Permet à un client non technique de modifier son site de deux façons complémentaires :
1. **Édition visuelle en direct (`/edit`)** directement sur les vraies pages du site (textes, images, repositionnement/zoom, texte alternatif SEO, icônes `lucide-react`, header/footer, SEO des pages).
2. **Connecteur MCP sécurisé (`/api/mcp`)** pour modifier le site en discutant avec une IA (**Claude**, **ChatGPT**, **Gemini**, **Cursor**, **Antigravity**, **Claude Code**, **Codex**).

---

## Fonctionnalités clés

- **Zéro base de données** : contenu stocké en JSON dans `src/content/` et médias dans `public/media/`.
- **Double mode de stockage automatique** :
  - `development` : lecture/écriture instantanée sur le disque local.
  - `production` : commits silencieux via l'API REST GitHub (déclenche le rebuild Vercel).
- **Flux brouillon sécurisé** :
  - **Enregistrer (`Ctrl + S`)** : sauvegarde locale dans `localStorage` (aucun commit GitHub).
  - **Aperçu** : affiche le rendu exact visiteur avec les brouillons en cours (y compris ceux proposés par l'IA via MCP).
  - **Mettre en ligne — Publier** : envoie **toutes** les modifications accumulées en un seul commit.
- **Protection éditoriale & SEO** :
  - URLs/slugs, hiérarchie `H1`/`H2`/`H3`, classes CSS/Tailwind et logique métier restent verrouillés dans le code.
  - `<EditableText>` en texte brut par défaut (`allowFormatting={false}`), `maxLength` et `required`.
  - `<EditableImage>` avec upload direct, **bibliothèque médias**, **repositionnement + zoom**, et **`Alt` SEO**.
  - `<EditableIcon>` avec 40 icônes `lucide-react` par défaut + chargement paresseux des 1 500+ icônes.
  - Modales dédiées : **Modifier le Header**, **Modifier le Footer**, **SEO des pages** (compteurs `60`/`160` car. + aperçu Google).
- **Connecteur MCP universel (`[SITE_NAME] - MCP`)** :
  - Compatible **Streamable HTTP** (`OPTIONS`/`GET`/`POST`/`DELETE`, CORS, `notifications/*`, `isError: true`, `readOnlyHint`).
  - Double authentification : **Bearer token** (`MCP_API_KEY`) **et** flux **OAuth2 + RFC 9728 + RFC 7591 (DCR) + PKCE**.
  - Toutes les modifications IA passent en brouillon (`mcp-drafts.json`) avant validation client dans `/edit`.

---

## Sécurité intégrée

- Mot de passe fort exigé en production (`EDITOR_PASSWORD` ≥ 16 car.), comparaison temps constant (SHA-256 + `crypto.timingSafeEqual`).
- Cookie de session `HttpOnly`, `Secure`, `SameSite=Strict`, signé HMAC-SHA256 (`EDITOR_SECRET` ≥ 32 car.), expiration **4 heures**.
- Anti-brute-force sans service externe : **honeypot invisible**, **rate limiting** par IP (5 tentatives / 15 min, Upstash Redis optionnel), délai **700 ms** sur échec.
- Protection **CSRF** (`Origin` / `Host`), **path traversal**, **prototype pollution**, et limite de payload (**1 Mo**).
- Upload d'images durci : **max 5 Mo**, whitelist stricte **`JPG / PNG / WebP / AVIF`** (**SVG bloqué**), contrôle des *magic bytes*, renommage aléatoire sûr, protection **SSRF** sur les téléchargements depuis URL (`https://` uniquement, blocage IP privées/locales).
- Aucune suppression de fichier possible via `/api/fastai-cms/*` ou `/api/mcp`.
- Aucune clé API ni secret exposé côté client.

---

## Contenu du kit

```text
FastAICMS/
├── DEPENDENCIES.md
├── env.example
├── GUIDE_CLIENT_TEMPLATE.md
├── INSTALL_PROMPT.md
├── README.md
├── scripts/
│   └── scan-containers.mjs
└── src/
    ├── FastAICMS/
    │   ├── auth.ts
    │   ├── security.ts
    │   ├── storage.ts
    │   └── components/
    │       ├── ChromeEditorModal.tsx
    │       ├── ColorPickerPopover.tsx
    │       ├── EditableIcon.tsx
    │       ├── EditableImage.tsx
    │       ├── EditableText.tsx
    │       ├── EditorBar.tsx
    │       ├── EditorProvider.tsx
    │       ├── SeoEditorModal.tsx
    │       └── index.ts
    └── app/
        ├── edit/page.tsx
        ├── .well-known/
        │   ├── oauth-authorization-server/route.ts
        │   └── oauth-protected-resource/route.ts
        └── api/
            ├── fastai-cms/
            │   ├── auth/route.ts
            │   ├── drafts/route.ts
            │   ├── media/route.ts
            │   ├── save/route.ts
            │   └── upload/route.ts
            └── mcp/
                ├── route.ts
                ├── authorize/route.ts
                ├── register/route.ts
                └── token/route.ts
```

---

## Installation rapide sur un nouveau projet Next.js

1. Copiez le dossier `FastAICMS/` à la racine du projet cible.
2. Vérifiez les dépendances décrites dans [DEPENDENCIES.md](./DEPENDENCIES.md) (`npm install lucide-react`).
3. Ouvrez [INSTALL_PROMPT.md](./INSTALL_PROMPT.md) et collez le prompt dans votre assistant IA (Antigravity / Cursor).
4. Configurez les variables d'environnement sur Vercel à partir de [env.example](./env.example).
5. Personnalisez et remettez [GUIDE_CLIENT_TEMPLATE.md](./GUIDE_CLIENT_TEMPLATE.md) au client.

### Auto-audit du site cible

```bash
node FastAICMS/scripts/scan-containers.mjs
```

---

## Variables d'environnement (Vercel & `.env.local`)

Ajoutez ces variables dans **Vercel → Votre projet → Settings → Environment Variables** *(et dans `.env.local` à la racine du projet pour tester en local)*, puis redéployez.

| Variable | Rôle | Comment la définir / générer |
| :--- | :--- | :--- |
| `SITE_NAME` | Nom affiché du site et du connecteur MCP (`[SITE_NAME] - MCP`) | Texte libre, ex. `Mon Site` |
| `EDITOR_PASSWORD` | Mot de passe de connexion à `/edit` *(min. 16 car. en prod : majuscules, minuscules, chiffres et caractères spéciaux)* | Mot de passe fort personnel |
| `EDITOR_SECRET` | Clé secrète qui signe les cookies de session (`HttpOnly`, HMAC-SHA256, *min. 32 car., hexadécimal **sans caractères spéciaux***) | Chaîne aléatoire *(commande ci-dessous, génère 64 car. `0-9a-f`)* |
| `MCP_API_KEY` | Clé Bearer pour authentifier un assistant IA sur `/api/mcp` *(min. 24 car., alphanumérique / hex **sans caractères spéciaux***) | Chaîne aléatoire *(commande ci-dessous)* |
| `MCP_OAUTH_CLIENT_ID` | *(Optionnel)* Identifiant OAuth2 pour ChatGPT / Claude / Gemini web *(sans espaces ni caractères spéciaux)* | Ex. `fastai-cms-mcp` |
| `MCP_OAUTH_CLIENT_SECRET` | *(Optionnel)* Secret OAuth2 *(min. 32 car., alphanumérique / hex **sans caractères spéciaux***) | Chaîne aléatoire *(commande ci-dessous)* |
| `GITHUB_TOKEN` | Token d'accès pour enregistrer les modifications en commit sur GitHub | GitHub → **Profil → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token** → **Expiration : 1 year** → **Only select repositories** *(sélectionner ce repo)* → **Contents : Read and write** |
| `GITHUB_OWNER` | Votre nom d'utilisateur ou d'organisation GitHub | Ex. `mon-compte-github` |
| `GITHUB_REPO` | Nom exact du dépôt GitHub du site | Ex. `mon-site-client` |
| `GITHUB_BRANCH` | Branche cible des commits *(optionnel, défaut `main`)* | `main` |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | *(Optionnel)* Rate limiting persistant sur Vercel serverless | Depuis un compte Upstash Redis gratuit |

### Générer des chaînes aléatoires sécurisées

Cette commande fonctionne sur **Windows (CMD / PowerShell), macOS et Linux** (Node.js étant déjà installé pour Next.js) :

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Relancez-la une fois par secret (`EDITOR_SECRET`, `MCP_API_KEY`, et `MCP_OAUTH_CLIENT_SECRET` si utilisé) pour obtenir une clé différente à chaque fois.

Voir [env.example](./env.example) pour le modèle complet à copier en `.env.local`.

---

## Licence

Usage interne / privé LFDEV — libre d'adaptation sur vos projets Next.js.
