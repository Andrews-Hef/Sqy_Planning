# AGENTS.md

Pour Codex et les autres assistants : lis [CLAUDE.md](CLAUDE.md) en entier avant toute modification. Ses règles s'appliquent à tous les agents, pas seulement à Claude.

L'essentiel :

- Travaille sur une branche créée depuis `dev` et ouvre la pull request vers `dev`. Jamais de commit direct ni de force push sur `main`.
- Beaucoup de contributeurs ne sont pas développeurs : explique en français simple, propose un plan avant de coder, et dis ce que tu n'as pas testé.
- Vérifie l'état d'une fonction dans [docs/priorites.md](docs/priorites.md) avant de la développer, et mets ce fichier à jour dans la même pull request.
- Demande l'accord d'un humain avant de toucher à la connexion, aux droits, aux migrations existantes ou au déploiement.
- Le dépôt est public : aucun secret, aucune vraie donnée de membre, aucune parole de chant protégée.
