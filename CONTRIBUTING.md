# Contribuer avec une IA

Pas besoin d'être développeur. Tu décris ce que tu veux, ton IA écrit le code, tu essaies le résultat, et une autre personne valide.

**La règle d'or : si tu n'as pas essayé le résultat toi-même, ne le propose pas.** Une IA peut dire « c'est fait » alors que ça ne marche pas.

## Installation, une seule fois

1. Crée ton propre compte GitHub et demande à être ajouté au dépôt. On ne partage jamais un compte.
2. Installe [Node.js 24](https://nodejs.org/) et [Docker Desktop](https://www.docker.com/products/docker-desktop/).
3. Demande à ton IA (Claude, Codex ou autre) :

> Récupère https://github.com/Andrews-Hef/Sqy_Planning, place-toi sur la branche dev et lance l'application sur mon ordinateur. Lis d'abord CLAUDE.md et README.md. Explique chaque étape et demande avant d'installer quelque chose.

L'application s'ouvre sur http://localhost:5173, avec des personnes inventées. **N'y mets jamais de vraies informations.**

## Pour chaque tâche

1. **Choisis une tâche** dans l'onglet Issues ou dans [les prochaines tâches](docs/prochaines-taches.md), et assigne-la-toi.
2. **Demande un plan avant le code :**

> Lis CLAUDE.md et la tâche ci-dessous. Regarde ce qui existe déjà. Propose un plan court, dis-moi quels fichiers tu vas toucher, et attends mon accord.

3. **Laisse l'IA coder** sur une branche créée depuis `dev`, par exemple `feat/annonces`.
4. **Essaie toi-même**, avec le compte admin et le compte membre, sur ordinateur et en taille téléphone.
5. **Fais relire par une nouvelle conversation ou une autre IA :**

> Relis ces changements comme un développeur exigeant. Cherche les bugs, les droits d'accès manquants côté API, les données personnelles exposées, les clés dans le code et les changements sans rapport avec la tâche.

6. **Lance les vérifications :** `npm run lint`, `npm test`, `npm run build`.
7. **Ouvre une pull request vers `dev`**, avec une capture d'écran. Jamais vers `main`.

## Qui valide quoi

| Changement | Validation |
|---|---|
| Texte, couleur, documentation | Un autre membre du groupe |
| Nouvel écran, nouvelle fonction | Un autre membre, après l'avoir essayé |
| Connexion, droits, base de données, serveur, données personnelles | Le responsable du dépôt |

## Quand ça bloque

- **L'IA tourne en rond :** après trois essais ratés, repars d'une nouvelle conversation avec une demande plus petite.
- **Trop de fichiers changés :** demande-lui de revenir en arrière et de faire seulement la tâche.
- **Tu as publié un mot de passe ou une clé :** préviens le groupe et remplace la clé tout de suite. L'effacer du code ne suffit pas, car ce dépôt est public.

## Limiter les coûts

Chacun utilise son propre abonnement. Une petite tâche par conversation consomme moins et marche mieux.
