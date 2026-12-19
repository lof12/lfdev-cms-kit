# Guide d'utilisation — [NOM_DU_SITE]

Bienvenue dans l'espace d'administration de **[NOM_DU_SITE]**.  
Ce guide explique comment modifier vos textes et images en toute autonomie, **sans toucher au code**.

---

## 1. Modifier votre site en direct (`/edit`)

1. Ouvrez votre navigateur et rendez-vous sur :  
   **`[URL_DU_SITE]/edit`**
2. Saisissez votre **mot de passe éditeur** et cliquez sur **Se connecter**.
3. Vous arrivez sur votre site avec le **menu latéral gauche** et la **barre d'outils en bas** :
   - **Modifier un texte** : cliquez directement sur le texte et tapez votre modification.
   - **Modifier une image** : survolez l'image pour choisir **Changer l'image**, **Bibliothèque**, **Repositionner** (glisser + zoom) ou **Alt** (texte SEO).
   - **Modifier une icône** : cliquez sur l'icône pour choisir une nouvelle icône.
   - **Header / Footer / SEO** : utilisez les boutons dédiés dans le menu de gauche.
4. **Enregistrer vos brouillons (`Ctrl + S`)** : cliquez sur **Enregistrer** pour sauvegarder localement au fur et à mesure (sans mettre en ligne à chaque petite correction).
5. **Vérifier le résultat** : cliquez sur **Aperçu** pour voir la page exactement comme un visiteur (avec toutes vos modifications en brouillon).
6. **Publier** : quand tout vous convient, cliquez sur **Mettre en ligne — Publier** dans le menu de gauche. Le site se met automatiquement à jour en **~30 secondes**.
7. **Quitter** : cliquez sur **Quitter le mode Édition** en bas du menu de gauche.

> *Astuce : les adresses des pages (URLs/slugs) et la mise en page sont verrouillées automatiquement pour protéger votre référencement Google et la stabilité du design.*

---

## 2. Modifier votre site en parlant à votre IA (Connexion MCP)

Vous pouvez aussi demander à votre assistant IA (Claude, Cursor ou Antigravity) de modifier un texte, un tarif ou d'importer une image.  
**Sécurité garantie** : toutes les modifications faites par votre IA arrivent d'abord **en brouillon** dans **`[URL_DU_SITE]/edit`** pour que vous puissiez les vérifier avant de publier.

### A. Configuration sur **Claude Desktop**
1. Ouvrez le fichier de configuration de Claude Desktop :
   - **Windows** : appuyez sur `Win + R`, tapez `%APPDATA%\Claude\claude_desktop_config.json` puis Entrée.
   - **Mac** : ouvrez le Finder → *Aller → Aller au dossier…* → `~/Library/Application Support/Claude/claude_desktop_config.json`.
2. Collez le bloc JSON suivant (ou ajoutez la section `" [NOM_DU_SITE] - MCP "` dans `"mcpServers"` si le fichier existe déjà) :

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
3. Enregistrez le fichier (`Ctrl + S` / `Cmd + S`) puis **fermez et relancez Claude Desktop**.

### B. Configuration sur **Cursor**
1. Ouvrez **Cursor → Settings (`Ctrl + ,` / `Cmd + ,`) → Features → MCP**.
2. Cliquez sur **+ Add New MCP Server** (ou **Edit mcp.json**).
3. Collez le bloc JSON suivant :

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
4. Enregistrez et vérifiez que le **voyant vert** apparaît à côté de **`[NOM_DU_SITE] - MCP`**.

### C. Configuration sur **Antigravity**
1. Ouvrez **`~/.gemini/config/mcp_config.json`** (ou via **Settings → MCP Servers**).
2. Collez le bloc suivant :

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

### D. Connexion web **OAuth2** (ChatGPT / Claude / Gemini)
1. **Prérequis** : vérifiez que les variables d'environnement **`MCP_OAUTH_CLIENT_ID`** et **`MCP_OAUTH_CLIENT_SECRET`** ont bien été créées et ajoutées dans **Vercel → Settings → Environment Variables** *(et redéployées)*.
2. Dans **Paramètres → Connecteurs / Applications personnalisées**, ajoutez l'URL :  
   **`[URL_DU_SITE]/api/mcp`**
3. **Ne vous contentez pas d'ajouter l'URL** : cliquez sur **Paramètres avancés** dans l'outil (ChatGPT, Claude ou Gemini) et renseignez votre **`MCP_OAUTH_CLIENT_ID`** et votre **`MCP_OAUTH_CLIENT_SECRET`**.
4. Lorsque la page d'autorisation s'ouvre, saisissez votre **mot de passe éditeur** (le même que sur `/edit`).

---

### 3 exemples de demandes simples à dire à votre IA
1. *« Liste les fichiers de contenu de mon site via `[NOM_DU_SITE] - MCP`. »*
2. *« Change le numéro de téléphone affiché sur le site en 04 00 00 00 00. »*
3. *« Remplace le titre principal de la page d'accueil par "Nouveau titre clair et accrocheur". »*

Ouvrez ensuite **`[URL_DU_SITE]/edit`** pour vérifier vos brouillons et cliquer sur **Mettre en ligne — Publier**.
