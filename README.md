# Rassemble

Plateforme modulaire de gestion de communauté (église / association) : annuaire des membres, planification des cultes et des bénévoles, groupes, agenda et présences, dons, et un portail membre.

## Structure

```
apps/web         front React (Vite)
apps/api         API NestJS + PostgreSQL (Prisma)
packages/shared  types partagés entre le front et l'API
```

## Démarrer en local

Prérequis : Node 24, Docker.

```sh
npm install
npm run db:up                                  # PostgreSQL dans Docker (port 5432)
cp apps/api/.env.example apps/api/.env
npm run prisma:migrate -w @rassemble/api       # crée les tables
npm run seed -w @rassemble/api                 # données de démonstration
npm run dev:api                                # API sur http://localhost:3000/api
npm run dev:web                                # front sur http://localhost:5173
```

Comptes de démo (mot de passe `rassemble`) : `julien.roux@exemple.fr` (administrateur) et `sophie.martin@exemple.fr` (membre). La documentation de l'API (Swagger) est sur http://localhost:3000/api/docs.

Relancer `npm run seed -w @rassemble/api` remet les données de démo à zéro.

## Tests sur PostgreSQL

Les tests ordinaires se lancent avec `npm test`. Les scénarios sur une vraie base demandent une base réservée aux tests, dont le nom contient « test » (toute autre est refusée). Ils y créent, modifient et suppriment des données fictives. Ne jamais utiliser une base de production.

```sh
TEST_DATABASE_URL=postgresql://…/rassemble_test npm run test:base
```

La commande applique les migrations, construit l'API et lance tous les tests, en une minute environ. Arrêter `dev:api` avant : elle reconstruit `dist`. Le compte PostgreSQL doit pouvoir créer des bases. La CI lance la même commande.

## Déployer sur un serveur (Docker + Caddy)

Sur le serveur, dans un clone du dépôt :

```sh
cp .env.production.example .env     # puis remplir les mots de passe et secrets (openssl rand -hex 32, une fois par secret)
docker compose -f docker-compose.prod.yml up -d --build
```

Trois conteneurs démarrent : `db` (PostgreSQL, volume `db-data`), `api` (applique les migrations au démarrage) et `web` (sert le front et relaie `/api` et `/socket.io` vers l'API). Seul `web` est exposé, sur `127.0.0.1:8080`.

Ajouter le site au Caddy de l'hôte (voir [deploy/Caddyfile.example](deploy/Caddyfile.example)) :

```
rassemble.mon-domaine.fr {
	reverse_proxy 127.0.0.1:8080
}
```

Créer le premier administrateur (il crée aussi les équipes et types de culte par défaut) :

```sh
docker compose -f docker-compose.prod.yml exec api node dist/cli/create-admin.js prenom.nom@mail.fr Prénom Nom
```

Le mot de passe généré est affiché (ou passer `-e ADMIN_PASSWORD=…` à `exec`). Ajouter `--genre F` à la fin pour une administratrice (`M` par défaut). Sur un compte existant, la commande le rend administrateur, remplace son mot de passe, efface ses rôles délégués et coupe ses sessions ouvertes.

**Renseigner l'église** : une fois connecté, menu **Réglages** → « Informations de l'église » (nom, ville, contact). Le nom et la ville s'affichent dans la barre latérale et sur la page de connexion.

**Page publique** : Réglages → « Page publique » pour mettre en ligne `/bienvenue`, lisible sans connexion (présentation, horaires, adresse, liens). Elle est désactivée par défaut ; le lien de don et les annonces du site se publient chacun par une case à part.

**Administrateurs** : Réglages → « Administrateurs » liste les admins et permet de donner ou retirer le rôle à un compte existant. Gardez-en au moins deux.

**Rôles délégués** : Réglages → « Rôles délégués » donne à un membre la gestion d'un ou plusieurs domaines (chants, planning, annonces, présences, formulaires…) sans l'accès complet. Dans ces domaines, ce qui est écrit ci-dessous pour un admin vaut aussi pour le responsable, sauf les exceptions du [guide](docs/roles-et-permissions.md) (import, export et fusion de fiches, listes…).

**Autres outils** : Réglages → « Clés d'accès pour d'autres outils » laisse le site de l'église ou un écran d'accueil lire les événements, les cultes et les annonces du site, sans rien de l'annuaire. Voir [l'exemple d'appel](docs/roles-et-permissions.md#connecter-un-autre-outil).

**Fiches en double** : sur une fiche, « Fusionner » compare deux fiches et montre ce qui sera rattaché avant de confirmer. L'autre fiche est supprimée, sans retour possible.

**Journal des modifications** : Réglages → « Ouvrir le journal » montre qui a créé, modifié, supprimé ou exporté quoi, et quand (administrateurs). Le contenu n'y est jamais enregistré.

**Préparer les cultes** : Cultes → « Équipes et types ». Une installation neuve contient trois types et quatre équipes d’exemple, à renommer ou supprimer. Pour chaque type : l'heure habituelle et les équipes qui y servent. Pour chaque équipe : ses postes et son responsable. « Mettre la trame du sabbat » remplit le modèle d'un type avec l'école du sabbat et le culte. Dans un culte, « Remplir les rôles » met chaque nom sur toutes ses lignes, et « Fiche technique » réunit micros, commentaires et vidéos à projeter ; chaque personne peut préparer ses propres moments depuis le portail (Planning). Le jour du culte, « Suivre en direct » (sur le culte, et dans le portail là où le déroulé se lit) montre le moment en cours, le temps écoulé, le moment suivant et l'avance ou le retard. Seuls les comptes qui peuvent modifier le culte le lancent, avancent, reviennent en arrière et le terminent (« Relancer » reprend là où on en était). L'écran reste allumé quand le navigateur le permet. Un modèle peut aussi se créer depuis un plan déjà préparé (« Enregistrer comme modèle ») ; les plans créés ensuite partent de ce modèle. L'onglet « Chants » contient la bibliothèque des chants. Les paroles d'un chant se saisissent en sections (couplet, refrain, pont…) ; « Coller les paroles » les découpe aux lignes vides, à vérifier avant d'enregistrer. La fiche d'un chant propose « Télécharger les paroles » (texte brut .txt). « Rapport » liste les chants chantés sur une période, avec leurs dates, leur auteur et leur numéro CCLI, et s'exporte en CSV ; les chants sans numéro et ceux qui ne sont pas reliés à la bibliothèque sont signalés à part. L'onglet « Grille » montre toutes les équipes sur 4, 8 ou 12 semaines : confirmations, refus, postes à pourvoir et conflits. « Importer » lit plusieurs fichiers .txt (un par chant), à vérifier avant d'enregistrer ; sur un plan, « Paroles des chants » télécharge les paroles du déroulé, numérotées, dans une archive .zip. Dans l'onglet « Équipes » d'un plan à venir, « Ouvrir aux inscriptions » laisse les membres de l'équipe (ceux qui portent son étiquette, et son responsable) prendre un poste depuis leur portail. Chaque type a aussi une catégorie, qui donne sa couleur dans l'agenda. Après la mise à jour, tous les types existants sont en « Culte » : changez par exemple celui des soirées de prière.

**Salles et inscriptions** : Agenda → « Salles et matériel » pour enregistrer les salles et le matériel prêté. On les réserve ensuite en modifiant un événement ; une salle déjà prise sur le créneau est refusée. Dans le même formulaire, « Inscriptions » ouvre l'inscription depuis le portail (places, date limite, question) ; la liste des inscrits et l'export CSV sont sur la fiche de l'événement. « Répartitions » y place les inscrits confirmés par bus, chambre ou table, à la main ou automatiquement ; « Montrer aux inscrits » fait voir à chacun son propre emplacement dans le portail. Le fuseau horaire utilisé pour les dates limites est `Europe/Paris` (variable `APP_TIME_ZONE` pour le changer). Un membre peut proposer un événement depuis le portail ; un admin l'accepte (onglet « Demandes »), en le corrigeant si besoin, ou le refuse avec un motif. Pour un événement qui dure plusieurs jours, cochez « Sur plusieurs jours de suite » en le créant : les membres choisissent leurs jours dans le portail.

**Agenda externe** : dans le portail, Mon agenda → « Dans l’agenda de mon téléphone », chacun crée une adresse secrète à ajouter dans Google Agenda, Apple Calendrier ou Outlook (ses services et les événements). L'adresse n'est affichée qu'une fois ; la renouveler ou la supprimer coupe l'ancienne, tout comme le retrait de l'accès, mais pas un changement de mot de passe. Le serveur doit être accessible depuis Internet.

**Rencontres des groupes** : sur la fiche d'un groupe (admin) ou sur sa page dans le portail (responsable), « Ajouter » crée une rencontre datée ou une série. Les membres y répondent depuis le portail ; seuls le responsable et les admins voient les noms.

**Messages privés** : dans le portail, l'enveloppe en haut de l'écran ou « Écrire » à côté d'un nom, dans un groupe ou dans l'annuaire. Réservés aux adultes ; rien à activer. Les administrateurs ne peuvent pas les lire dans l'application : ils voient seulement un message qu'une personne leur signale (Réglages → « Messages signalés »). Les messages ne sont pas chiffrés de bout en bout, et figurent dans les sauvegardes. Voir [qui lit quoi](docs/roles-et-permissions.md#messages-privés--qui-lit-quoi).

**Liens d'un groupe** : sur la fiche d'un groupe (admin) ou sur sa page dans le portail (responsable), « Liens utiles » → « Ajouter » partage une adresse web avec un titre et une note. Seuls les membres du groupe et les admins les voient ; 20 liens au plus par groupe.

**Fichiers des chants et des groupes** : PDF, MP3 ou M4A, 15 Mo au plus chacun. Sur la fiche d'un chant (10 au plus), ils sont lus par l'équipe des plans où le chant est prévu, dans « Accords ». Dans un groupe (20 au plus), par ses membres ; son responsable et les admins les ajoutent ou les suppriment. Les partitions et les enregistrements sont souvent protégés : déposer seulement ce que l'église a le droit de partager.

**Entrée dans un groupe** : libre, sur demande ou confidentielle, au choix de l'admin. Le responsable traite les demandes depuis le portail.

**Sortie des enfants** : Agenda → Check-in (droit « Présences »). Chercher l'enfant, toucher l'icône de bébé : son arrivée est pointée et un code de 4 signes s'affiche **une seule fois**, à noter par le parent. Tant qu'il est affiché, les frères et sœurs reçoivent le même. À la sortie, entrer le code du parent rend les enfants de ce code ; un code faux est refusé. Code perdu : vérifier l'identité de la personne, puis noter son nom.

**Importer des fiches** : Personnes → « Importer » (admin). Fichier Excel (.xlsx), CSV ou texte séparé par des tabulations, 1 000 lignes et 1 Mo au maximum ; au-delà, découpez-le en recopiant la ligne de titres. Un modèle est proposé. D'un fichier Excel, seule la première feuille visible est lue, et un titre seul au-dessus du tableau est ignoré ; un ancien .xls ou un fichier protégé par un mot de passe est à enregistrer de nouveau en .xlsx. Les colonnes sont associées automatiquement (modifiable), puis un aperçu montre les lignes prêtes, les erreurs et les doublons probables (même e-mail, ou même nom et prénom sans tenir compte des accents), ignorés par défaut. Rien n'est créé tant qu'une ligne est en erreur, et l'import ne crée aucun accès ni invitation. Pour réimporter un export de Rassemble, cochez « Ce fichier est un export de Rassemble » si l'aperçu le propose. L'aperçu signale les colonnes non importées, celles entre lesquelles il faut choisir et les téléphones dont le zéro a disparu. Pour garder une colonne inconnue (code postal…), créez d'abord un champ personnalisé du même nom. Pour un champ à plusieurs choix, séparez-les par des virgules dans la cellule. « Exporter » télécharge toutes les fiches au même format. Les colonnes « Nom du foyer » et « Rôle dans le foyer » (Adulte ou Enfant ; sans rôle, enfant avant 18 ans) réunissent les lignes d'un même foyer. Si un foyer porte déjà ce nom, l'aperçu montre ses membres et vous choisissez, chaque fois, de le rejoindre ou d'en créer un autre. À l'export, deux foyers du même nom sont numérotés pour rester séparés.

**Listes de fiches** : Personnes → « Nouvelle liste » (admin). Une liste garde des critères (statut, étiquettes, ville, groupe, équipe, âge, date d’arrivée, coordonnées manquantes, foyer, champs personnalisés), pas des noms : elle se met à jour à chaque ouverture et s'exporte en CSV. Si le groupe ou l'équipe choisis sont supprimés, la liste l'indique et n'affiche personne. Même chose si un champ personnalisé ou un choix demandé est supprimé.

**Tâches** : les administrateurs notent ce qu'il y a à faire, avec une date limite, un responsable et une personne concernée si besoin. Les membres ne les voient pas. L'application n'envoie aucun rappel.

**Parcours** : depuis Personnes, les administrateurs suivent des personnes étape par étape (accueil d'un visiteur, adhésion…), avec un délai conseillé et un responsable si besoin. Les membres ne voient pas ces écrans, mais leurs parcours figurent dans le fichier de leurs données : choisissez des noms d'étapes que la personne peut lire. L'application n'envoie aucun rappel.

**Préférences des bénévoles** : chacun peut indiquer combien de fois par mois il souhaite servir, ainsi que les cultes et les moments de la journée (matin, après-midi, soir) qu'il préfère. Les admins et les responsables du planning voient ces préférences. Sur un culte à venir, ils peuvent demander une proposition pour les postes vides, retirer des personnes, puis valider : les bénévoles voient la demande dans leur portail, sans message envoyé. Quand quelqu'un est affecté à la main, l'application signale ses préférences non respectées, sans l'empêcher. Chacun peut aussi demander à servir de préférence le même jour que son foyer.

**Liens des chants** : une adresse http:// ou https:// est demandée pour un chant ou un arrangement. Un ancien lien écrit autrement est gardé tant qu'on ne le change pas. Un chant peut avoir jusqu'à 10 autres liens nommés (enregistrement, partition, vidéo), visibles des bénévoles prévus sur un culte où il est chanté.

**Statistiques** : Personnes → « Statistiques » (admin). Évolution des fiches par date d'arrivée, statuts, âges, participation aux groupes, équipes et foyers, présences comptées par mois, avec export CSV. Des totaux seulement, sans aucun nom.

**Champs personnalisés** : dans les Réglages, les admins ajoutent leurs propres champs aux fiches (texte, date, oui/non, un ou plusieurs choix dans une liste). Seuls les admins les voient, et ils sont dans l'export CSV et reconnus à l'import par le nom de la colonne ; ils servent aussi de critères dans les listes ; chacun retrouve ses propres valeurs en téléchargeant ses données.

**Formulaires** : un admin écrit des questions (texte, oui/non, date, choix), puis ouvre le formulaire. Les membres connectés répondent depuis l'accueil de leur portail et peuvent modifier ou retirer leur réponse jusqu'à la fermeture. Les admins et les responsables des formulaires lisent les réponses, avec les totaux et un export CSV. Ne demandez pas d'information sensible (santé, situation familiale) sans nécessité. L'application n'envoie aucun e-mail.

**Foyers et données personnelles** : sur la fiche d'une personne, un admin peut la relier à un foyer (visible des admins seulement) et télécharger un fichier JSON avec ce que l'application conserve sur elle (pour les messages privés, seulement leur nombre). Chaque membre peut télécharger ses propres données en bas de l'accueil du portail, sans les notes de suivi.

**Inviter les membres** : sur la fiche d'une personne (Personnes → fiche), carte « Accès à l'application » → « Créer l'accès ». Un lien d'invitation s'affiche : le copier ou l'envoyer depuis sa messagerie. La personne y choisit son mot de passe. Le même endroit sert à changer le rôle, générer un lien de réinitialisation ou retirer l'accès.

**Mettre à jour** : `git pull && docker compose -f docker-compose.prod.yml up -d --build`.

**Sauvegarder** la base :

```sh
docker compose -f docker-compose.prod.yml exec -T db pg_dump -U rassemble -Fc rassemble > sauvegarde-$(date +%F).dump
```

Ce fichier contient les données des membres : le ranger hors du serveur, jamais dans le dépôt (`*.dump` est ignoré par git).

Chaque jour, automatiquement : [deploy/sauvegarder.sh](deploy/sauvegarder.sh), à programmer selon [docs/mise-en-ligne.md](docs/mise-en-ligne.md#sauvegarde-automatique).

**Restaurer** une sauvegarde. Les données actuelles sont **remplacées** : en faire d'abord une sauvegarde. Sur un serveur neuf, commencer par `up -d --build`.

```sh
docker compose -f docker-compose.prod.yml stop web api
docker compose -f docker-compose.prod.yml exec -T db dropdb -U rassemble --force rassemble
docker compose -f docker-compose.prod.yml exec -T db createdb -U rassemble rassemble
docker compose -f docker-compose.prod.yml exec -T db pg_restore -U rassemble -d rassemble --single-transaction --exit-on-error < sauvegarde.dump
docker compose -f docker-compose.prod.yml up -d     # applique les migrations plus récentes que la sauvegarde
```

**Données de démonstration**, sur un serveur d'essai seulement : cette commande **vide toutes les tables**, et le mot de passe des comptes de démo est public.

```sh
docker build --target build -f apps/api/Dockerfile -t rassemble-demo .
docker run --rm --network rassemble_default \
  -e DATABASE_URL="$(docker compose -f docker-compose.prod.yml exec -T api printenv DATABASE_URL)" \
  rassemble-demo npm run seed -w @rassemble/api
```

**Sur téléphone** : le portail s'installe depuis le navigateur (une aide s'affiche sur l'accueil du portail). Il faut le HTTPS. Sans connexion, une page l'indique ; aucune donnée n'est gardée hors ligne.

Liste des étapes, et ce qui a déjà été essayé : [docs/mise-en-ligne.md](docs/mise-en-ligne.md).

## Publier une version

Les images de production sont publiées sur GHCR (`ghcr.io/andrews-hef/rassemble-api` et `rassemble-web`) par le workflow `.github/workflows/release.yml`, à partir d'un tag de version posé sur `main`.

1. Ouvrir une pull request `dev` → `main` et la fusionner.
2. Taguer le commit fusionné et pousser le tag :

   ```sh
   git switch main && git pull
   git tag -a v0.1.0 -m "v0.1.0 : première version"
   git push origin v0.1.0
   ```

Le workflow vérifie que le tag est sur `main`, relance lint, tests et build, construit les deux images, les scanne avec Trivy (échec sur une faille CRITICAL/HIGH corrigeable ; exceptions dans `.trivyignore`), puis les publie avec les tags `0.1.0` et `sha-<court>` (jamais `latest`) et crée la Release GitHub.

## Stack

React 19 · TypeScript · Vite · Tailwind CSS v4 · Zustand · React Router · Lucide · NestJS · Prisma · PostgreSQL · Socket.IO

## Contribuer

Le développement se fait sur la branche `dev` ; `main` est protégée et ne reçoit que des pull requests depuis `dev`. Les contributeurs externes ouvrent une PR vers `dev` depuis une branche `feat/…` ou `fix/…`. Voir [CLAUDE.md](CLAUDE.md) pour les conventions.

Pour débuter, surtout avec une IA : [CONTRIBUTING.md](CONTRIBUTING.md). Ce qui est prévu : [les priorités](docs/priorites.md) et [les prochaines tâches](docs/prochaines-taches.md).

## Licence

Copyright © 2026 Andrews-Hef.

Rassemble est un logiciel libre distribué sous la licence [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0). Vous pouvez l'utiliser, le modifier et le redistribuer ; si vous hébergez une version modifiée accessible à d'autres personnes (par exemple en ligne), vous devez leur fournir le code source de vos modifications sous la même licence.
