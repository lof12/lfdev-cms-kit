# Guide d'utilisation — [NOM_DU_SITE]

Bienvenue dans l'espace d'administration **PowerAICMS** de **[NOM_DU_SITE]**.  
Ce guide explique comment modifier vos textes, vos images et vos données en toute autonomie, **sans toucher au code** et avec **mise en ligne immédiate**.

---

## 1. Modifier votre site en direct (`/edit`)

1. Ouvrez votre navigateur et rendez-vous sur :  
   **`[URL_DU_SITE]/edit`**
2. Saisissez votre **mot de passe éditeur** puis cliquez sur **Se connecter** (la vérification anti-robot locale s'effectue automatiquement en arrière-plan).
3. Vous arrivez directement sur votre site en **Mode Édition**, avec le menu latéral gauche et la **barre flottante en bas de l'écran** :
   - **Modifier un texte** : survolez un texte (un contour pointillé et son libellé apparaissent), cliquez dessus et tapez votre modification.
   - **Modifier une image** : survolez l'image pour :
     - **Changer l'image** (upload direct sur votre espace sécurisé avec prévisualisation immédiate),
     - **Bibliothèque** (réutiliser une image déjà envoyée),
     - **Repositionner** (glisser l'image + régler le zoom),
     - **Alt** (modifier la description SEO de l'image).
   - **Modifier une icône** : cliquez sur une icône pour en choisir une autre.
   - **Header / Footer / SEO** : utilisez les raccourcis dédiés dans le menu de gauche.
4. **Vérifier le résultat** : cliquez sur **Aperçu** dans la barre du bas pour visualiser la page exactement comme un visiteur.
5. **Annuler** : cliquez sur **Annuler** si vous souhaitez revenir à la version publiée avant d'enregistrer.
6. **Publier instantanément** : cliquez sur **Publier** dans la barre du bas (ou le menu gauche).
   - Le message **« Modifications publiées instantanément ! »** s'affiche : **votre site public est à jour en moins d'une seconde** (aucune attente de reconstruction).
   - Chaque publication conserve automatiquement un historique de sécurité dans la base de données.
7. **Se déconnecter** : cliquez sur **Déconnexion** dans la barre du bas (ou dans le menu de gauche) lorsque vous avez terminé.

> *Bon à savoir : les adresses des pages (URLs/slugs), la structure SEO et la mise en page graphique sont volontairement verrouillées pour protéger votre référencement Google et l'esthétique du site.*

---

## 2. Modifier votre site en parlant à votre IA (Connexion MCP)

Vous pouvez également demander à votre assistant IA (**Claude Desktop**, **Cursor** ou **Antigravity**) de consulter ou mettre à jour le contenu et les images de **[NOM_DU_SITE]** via le connecteur sécurisé **`[NOM_DU_SITE] - MCP`**.

Toutes les modifications effectuées par l'IA sont validées côté serveur et tracées dans l'historique d'audit (aucune suppression destructive n'est possible).
- **Publication directe** : l'IA peut publier instantanément une modification validée.
- **Mode brouillon (`cms_drafts`)** : si vous préférez relire avant mise en ligne, demandez simplement à l'IA d'**enregistrer en brouillon** (`create_draft` ou `as_draft: true`). Le site public reste inchangé jusqu'à ce que vous validiez la publication (via `/edit` ou en demandant à l'IA de publier le brouillon).

### A. Configuration sur **Claude Desktop** (Windows & Mac)

1. Ouvrez le fichier de configuration de Claude Desktop :
   - **Windows** : appuyez sur `Win + R`, saisissez `%APPDATA%\Claude\claude_desktop_config.json` puis appuyez sur Entrée.
   - **Mac** : ouvrez le Finder → *Aller → Aller au dossier…* → `~/Library/Application Support/Claude/claude_desktop_config.json`.
2. Ajoutez le bloc JSON suivant (ou ajoutez la clé `"[NOM_DU_SITE] - MCP"` dans `"mcpServers"` si le fichier existe déjà) :

```json
{
  "mcpServers": {
    "[NOM_DU_SITE] - MCP": {
      "url": "[URL_DU_SITE]/api/mcp",
      "headers": {
        "Authorization": "Bearer [MCP_API_KEY]"
      }
    }
  }
}
```

3. Enregistrez le fichier (`Ctrl + S` / `Cmd + S`), puis **fermez complètement et relancez Claude Desktop**.

### B. Configuration sur **Cursor**

1. Ouvrez **Cursor → Settings (`Ctrl + ,` / `Cmd + ,`) → Features → MCP**.
2. Cliquez sur **+ Add New MCP Server** (ou ouvrez `.cursor/mcp.json`).
3. Collez la configuration suivante :

```json
{
  "mcpServers": {
    "[NOM_DU_SITE] - MCP": {
      "url": "[URL_DU_SITE]/api/mcp",
      "headers": {
        "Authorization": "Bearer [MCP_API_KEY]"
      }
    }
  }
}
```

4. Enregistrez et vérifiez que le **voyant vert** s'affiche à côté de **`[NOM_DU_SITE] - MCP`**.

### C. Configuration sur **Antigravity**

1. Ouvrez **`~/.gemini/config/mcp_config.json`** (ou passez par **Settings → MCP Servers**).
2. Ajoutez le bloc suivant :

```json
{
  "mcpServers": {
    "[NOM_DU_SITE] - MCP": {
      "url": "[URL_DU_SITE]/api/mcp",
      "headers": {
        "Authorization": "Bearer [MCP_API_KEY]"
      }
    }
  }
}
```

3. Enregistrez et rechargez la fenêtre Antigravity.

### D. *(Optionnel)* Connecteur web **OAuth2** (Claude Web / ChatGPT / Gemini)

1. Dans les paramètres de connecteurs personnalisés de votre assistant, ajoutez l'URL **`[URL_DU_SITE]/api/mcp`** sous le nom **`[NOM_DU_SITE] - MCP`**.
2. Si des identifiants OAuth2 (`MCP_OAUTH_CLIENT_ID` / `MCP_OAUTH_CLIENT_SECRET`) ont été configurés, renseignez-les dans **Paramètres avancés**.
3. Saisissez votre **mot de passe éditeur** (le même que sur `/edit`) sur la page d'autorisation.

---

### 3 exemples de prompts à utiliser avec `[NOM_DU_SITE] - MCP`

1. **Consulter les sections éditables :**  
   *« Liste tous les contenus disponibles sur mon site via `[NOM_DU_SITE] - MCP` et affiche les textes actuels de la page d'accueil. »*
2. **Préparer une modification en brouillon (sans publier tout de suite) :**  
   *« Via `[NOM_DU_SITE] - MCP`, prépare en brouillon une nouvelle accroche pour la page d'accueil mettant en avant notre livraison rapide, sans publier pour l'instant, afin que je puisse la relire avant mise en ligne. »*
3. **Importer et placer une nouvelle image :**  
   *« Télécharge cette image HTTPS `https://exemple.com/nouvelle-photo.webp` via `[NOM_DU_SITE] - MCP` sous le nom `equipe-2026.webp`, puis place-la dans la section À propos avec le texte alternatif "Notre équipe en atelier". »*
