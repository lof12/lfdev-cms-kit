# Dépendances requises par `lfdev-cms-kit`

Le kit est volontairement **ultra-léger** et n'ajoute aucune base de données ni service tiers payant.

## Dépendances npm

| Paquet | Rôle |
| :--- | :--- |
| `lucide-react` | Icônes UI de la barre d'édition, modales et composant `EditableIcon` |
| `next` (App Router 14+) | Routes API, cookies serveur `next/headers`, `next/link`, `next/navigation` |
| `react` / `react-dom` (18 ou 19) | Composants clients et contexte `EditorProvider` |
| `tailwindcss` (v3 ou v4) | Styles des barres et modales d'édition |

### Commande d'installation (si `lucide-react` n'est pas déjà installé)

```bash
npm install lucide-react
```

## APIs Node.js natives utilisées
- `node:crypto` (HMAC-SHA256, `timingSafeEqual`, `randomBytes`)
- `node:fs` / `node:path` (stockage local en développement et script d'audit)

Aucune autre dépendance externe n'est nécessaire.
