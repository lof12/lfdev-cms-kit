# `PowerAICMS`

Kit CMS **100 % auto-hébergé, sécurisé et instantané** pour sites dynamiques, applications métier et e-commerce construits avec **Next.js (App Router) / Tailwind CSS + Supabase (Postgres + Storage + RLS) + Vercel**.

Conçu sur la même philosophie éditoriale que `FastAICMS`, mais propulsé par **Supabase** au lieu de l'API GitHub :
1. **Édition visuelle inline (`/edit`)** directement sur les vraies pages du site — design Tailwind, balises Hn et URLs/slugs SEO restent verrouillés.
2. **Publication instantanée (< 1 seconde)** via `revalidateTag('cms-content')` et `revalidatePath('/', 'layout')` (zéro attente de rebuild Vercel).
3. **Historique d'audit (`cms_audit_log`)** enregistré à chaque modification (`edit-ui` ou `mcp`) pour un rollback rapide.
4. **Serveur MCP distant sécurisé (`/api/mcp`)**, nommé **`[SITE_NAME] - MCP`**, connecté à Supabase Postgres & Storage pour piloter les contenus et médias depuis Claude, Cursor ou Antigravity.

---

## Fonctionnalités clés

- **Base de données Supabase Postgres + Storage + RLS** :
  - `cms_content` : contenus éditoriaux en JSONB indexés par `scope` (`siteSettings`, `navigation`, `home`, `about`, `services/plomberie`, etc.).
  - `cms_audit_log` : traçabilité complète (`previous_data`, `new_data`, `source`).
  - `cms_drafts` : brouillons en attente de validation (`pending` / `published` / `rejected`, accès `service_role` uniquement) pour relire les propositions IA ou préparer du contenu sans publier tout de suite.
  - `cms_login_attempts` : rate limiting persistant anti brute-force stockant uniquement le hash SHA-256 de l'IP (`service_role` uniquement, zéro compte Upstash requis).
  - Bucket `cms-media` : lecture publique pour afficher les images, écriture strictement réservée au `service_role` côté serveur.
  - `optional-ecommerce.sql` : modèle optionnel `categories` / `products` avec RLS prête à l'emploi.
- **Édition inline verrouillée SEO & anti-XSS** :
  - `<EditableText>` en **texte brut uniquement** (zéro `dangerouslySetInnerHTML`), contour pointillé au survol, label clair, `maxLength`, `required`.
  - `<EditableImage>` avec upload direct vers Supabase Storage, prévisualisation instantanée, bibliothèque médias, repositionnement + zoom, et texte `Alt` SEO.
  - `<EditableIcon>`, modales **Header / Footer**, **SEO des pages** et **Blog**.
  - `<EditorBar>` avec barre flottante fixe en bas de l'écran (compteur de modifs, **Annuler**, **Brouillon**, **Aperçu**, **Publier**, **Déconnexion**).
- **Connecteur MCP universel (`[SITE_NAME] - MCP`)** :
  - Conforme Streamable HTTP / JSON-RPC (`OPTIONS`/`GET`/`POST`/`DELETE`, CORS, `notifications/*`).
  - Outils : `list_content_scopes`, `get_content`, `update_content` (avec option `as_draft`), `list_drafts`, `create_draft`, `publish_draft`, `upload_image_from_url`.
  - Aucune opération de suppression destructive.

---

## Sécurité intégrée

- Authentification `/edit` par cookie `HttpOnly`, `Secure` (prod), `SameSite=Lax`, signé **HMAC-SHA256** (`EDITOR_SECRET` ≥ 32 car.), expiration **4 heures**.
- Comparaison en temps constant (`SHA-256` + `crypto.timingSafeEqual`) sur `EDITOR_PASSWORD` (min. 16 car. en prod, refus si absent/vide) et `MCP_API_KEY` (min. 24 car. en prod).
- Protection anti-bot **Proof-of-Work SHA-256 locale** (style ALTCHA, zéro compte tiers, zéro cookie tiers) active par défaut sur `/edit` — **Cloudflare Turnstile** reste supporté en option si les deux clés sont renseignées. Combinée au **honeypot invisible**, au **rate limiting persistant** par IP dans Supabase (`cms_login_attempts`, 5 tentatives / 15 min, Upstash Redis optionnel) et au délai artificiel **700 ms** sur échec.
- Protection **CSRF** (`Origin` / `Host`) sur `POST` / `DELETE` de `/api/powerai-cms/*`.
- Isolation stricte `import "server-only"` sur `supabase.ts`, `storage.ts` et `auth.ts` (`SUPABASE_SERVICE_ROLE_KEY` jamais exposée côté client).
- Validation stricte **Zod**, anti-pollution de prototype (`__proto__`, `constructor`, `prototype`), payload max **1 Mo**.
- Upload d'images durci : **max 5 Mo**, whitelist stricte **`JPG / PNG / WebP / AVIF`** (**SVG bloqué** côté API, *magic bytes* et bucket Supabase Storage), renommage sûr, protection **SSRF** avec résolution DNS sur `upload_image_from_url` (bloque `http://`, `localhost`, IP privées et `169.254.x.x`).
- En-têtes HTTP de sécurité (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`).

---

## Contenu du kit

```text
PowerAICMS/
├── .github/workflows/
│   └── update-poweraicms.yml
├── DEPENDENCIES.md
├── env.example
├── GUIDE_CLIENT_TEMPLATE.md
├── INSTALL_PROMPT.md
├── README.md
├── scripts/
│   └── scan-containers.mjs
├── supabase/
│   ├── schema.sql
│   └── optional-ecommerce.sql
├── tests/
│   └── security.test.mjs
└── src/
    ├── powerai-cms/
    │   ├── auth.ts
    │   ├── security.ts
    │   ├── storage.ts
    │   ├── supabase.ts
    │   ├── validation.ts
    │   └── components/
    │       ├── ArticleDraftImage.tsx
    │       ├── BlogEditorModal.tsx
    │       ├── ChromeEditorModal.tsx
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
            ├── powerai-cms/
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

## Démarrage rapide

1. Copiez `PowerAICMS/` à la racine de votre projet Next.js.
2. Installez les dépendances : `npm install @supabase/supabase-js server-only zod lucide-react`.
3. Exécutez [supabase/schema.sql](./supabase/schema.sql) dans le **SQL Editor** de votre projet Supabase.
4. Suivez [INSTALL_PROMPT.md](./INSTALL_PROMPT.md) pour scanner le site, générer `supabase/seed.sql` et brancher les composants.
5. Configurez les variables d'environnement d'après [env.example](./env.example) dans `.env.local` et sur **Vercel** :
   - `NEXT_PUBLIC_SUPABASE_URL` : **Project Overview → Copy → Project URL**.
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` : **Project Settings → API Keys → Publishable key** (`sb_publishable_...`).
   - `SUPABASE_SERVICE_ROLE_KEY` : **Project Settings → API Keys → Secret keys** (copier `default` ou en créer une ; serveur uniquement).
6. Remettez [GUIDE_CLIENT_TEMPLATE.md](./GUIDE_CLIENT_TEMPLATE.md) personnalisé au client.

### Générer des secrets aléatoires (Windows / macOS / Linux)

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Lancer les tests unitaires de sécurité

```bash
node --test PowerAICMS/tests/security.test.mjs
```
