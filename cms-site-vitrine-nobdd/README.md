# `lfdev-cms-kit`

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
- Aucune suppression de fichier possible via `/api/lfdev-cms/*` ou `/api/mcp`.
- Aucune clé API ni secret exposé côté client.

---

## Contenu du kit

```text
lfdev-cms-kit/
├── DEPENDENCIES.md
├── env.example
├── GUIDE_CLIENT_TEMPLATE.md
├── INSTALL_PROMPT.md
├── README.md
├── scripts/
│   └── scan-containers.mjs
└── src/
    ├── lfdev-cms/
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
            ├── lfdev-cms/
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

1. Copiez le dossier `lfdev-cms-kit/` à la racine du projet cible.
2. Vérifiez les dépendances décrites dans [DEPENDENCIES.md](./DEPENDENCIES.md) (`npm install lucide-react`).
3. Ouvrez [INSTALL_PROMPT.md](./INSTALL_PROMPT.md) et collez le prompt dans votre assistant IA (Antigravity / Cursor).
4. Configurez les variables d'environnement sur Vercel à partir de [env.example](./env.example).
5. Personnalisez et remettez [GUIDE_CLIENT_TEMPLATE.md](./GUIDE_CLIENT_TEMPLATE.md) au client.

### Auto-audit du site cible

```bash
node lfdev-cms-kit/scripts/scan-containers.mjs
```

---

## Variables d'environnement principales

Voir [env.example](./env.example) pour le détail complet :
`SITE_NAME`, `EDITOR_PASSWORD`, `EDITOR_SECRET`, `MCP_API_KEY`, `MCP_OAUTH_CLIENT_ID`, `MCP_OAUTH_CLIENT_SECRET`, `GITHUB_TOKEN`, `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_BRANCH` *(et optionnellement `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`)*.

---

## Licence

Usage interne / privé LFDEV — libre d'adaptation sur vos projets Next.js.
