# Cartes

Jeu de cartes à collectionner pour deux joueurs, installable sur téléphone (Android et iPhone).

- Application : https://sieurmacron.github.io/cartes/
- Chaque modification envoyée sur la branche `main` est déployée automatiquement (onglet **Actions**).
- Les cartes, photos, familles, le nom et le logo se gèrent depuis l'application : **Plus → Administration**.
- Modèle du tableur : `public/Cartes-modele.xlsx`.

## Organisation du code

- `src/` : l'application (React).
- `public/sw.js` : fonctionnement hors connexion et notifications.
- `supabase/migrations/` : la base de données (tables, règles du jeu, probabilités).
- `supabase/functions/push/` : envoi des notifications.
- `.github/workflows/` : déploiement automatique.
