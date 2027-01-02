# Mise en ligne

Les commandes exactes sont dans le [README](../README.md#déployer-sur-un-serveur-docker--caddy).

## Étapes

1. Choisir un serveur Linux avec Docker et Caddy, et un nom de domaine qui pointe vers lui.
2. Cloner le dépôt, copier `.env.production.example` en `.env`, remplir les trois secrets (le mot de passe de la base et les deux `JWT_…_SECRET`). Les deux secrets JWT doivent être différents, sinon l'API refuse de démarrer : à vérifier avant de mettre à jour un serveur déjà installé.
3. Démarrer : `docker compose -f docker-compose.prod.yml up -d --build`.
4. Ajouter le site au Caddy du serveur (modèle : `deploy/Caddyfile.example`), qui obtient le certificat HTTPS.
5. Créer le premier administrateur, se connecter, renseigner l'église.
6. Faire une sauvegarde, la restaurer, vérifier. **Ensuite seulement**, entrer de vraies personnes.
7. Programmer une sauvegarde chaque jour, copiée hors du serveur.

Garder une copie du `.env` en lieu sûr, hors du dépôt.

## Essayé en local le 23/12/2026

Sur un Mac (Docker, puce ARM), avec des données de démonstration. Dernier essai (mission 63) : `dev` à `88ee698`, sauvegardé, puis mis à jour vers la version qui réunit les propositions ouvertes, migration `preference_horaires` comprise. Un essai plus tôt le même jour avait mis à jour `7d52a47` vers `88ee698`.

- [x] Construction des images, démarrage sur une base vide, toutes les migrations appliquées.
- [x] Premier administrateur créé, connexion réussie, mauvais mot de passe refusé.
- [x] Mise à jour avec `up -d --build` : seule la migration manquante s'applique. Les 53 tables de données ont un contenu identique, colonne ajoutée mise à part. Le site n'a pas répondu pendant environ 6 secondes. Une session ouverte avant la mise à jour reste valable.
- [x] `deploy/sauvegarder.sh` puis `deploy/essayer-sauvegarde.sh` : 53 tables et 1 142 lignes restaurées, base temporaire supprimée, vraie base inchangée. Une sauvegarde coupée est refusée.
- [x] Sauvegarde, destruction de la base, restauration : contenu identique.
- [x] Sauvegarde d'avant la mise à jour restaurée sur la nouvelle version : la migration manquante est appliquée au démarrage, données identiques.
- [x] Arrêt de l'API et de la base, de la base seule, puis extinction complète (`down`, sans `-v`) : le service revient, les données restent.
- [x] Rôles : droit donné, limité à son domaine, puis retiré ; la session ouverte est coupée à chaque changement.
- [x] Mise à jour en direct entre deux comptes à travers Caddy, avant et après la mise à jour et les restaurations. Dans les journaux, une seule erreur de l'API : la connexion essayée pendant l'arrêt volontaire de la base.

Conditions de cet essai, différentes d'un vrai serveur :

- macOS n'a ni `flock` ni la commande `date` de Linux : deux petits remplaçants ont servi pour les scripts. Sans `flock`, ils s'arrêtent avec un message clair.
- La ligne `# syntax=docker/dockerfile:1` des Dockerfile a été retirée de la copie d'essai, pour ne télécharger aucune image de plus.
- Une partie de la construction était déjà en cache : sa durée n'a pas été mesurée utilement.
- L'interface n'a pas été parcourue dans un navigateur sur cette installation : page d'accueil, API et temps réel ont été vérifiés par un script.

Après `docker kill`, Docker ne relance pas l'API : il considère l'arrêt comme voulu. La relancer avec `up -d`. Si l'API s'arrête d'elle-même, elle redémarre seule.

Mémoire utilisée : environ 165 Mo au repos pour les trois conteneurs, 240 Mo juste après les essais. La construction des images en demande bien plus (non mesuré).

Non revérifié ce jour-là, essayé le 21/12 avec Chrome : portail installable, page « pas de connexion », passage à une nouvelle version.

Corrigé pendant l'essai du 21/12 :

- L'ancienne commande de restauration (`pg_restore --clean`) échouait avec une sauvegarde plus ancienne que le schéma, et l'API ne redémarrait plus.
- Après une mise à jour, le navigateur pouvait garder l'ancienne page, ou garder un an une mauvaise réponse pour un fichier disparu.
- Le réglage `APP_TIME_ZONE` n'était pas transmis à l'API.

## Essai d'affluence

`apps/api/scripts/essai-dimanche.mjs` simule un dimanche matin (mode d'emploi en tête du fichier). **Sur un serveur de test seulement** : il crée deux comptes admin.

Le 24/12/2026, sur un Mac, sans HTTPS et avec des téléphones simulés : 300 téléphones tiennent sur 2 processeurs (95 % des chargements en moins de 1,6 s, 95 % des pointages en moins de 51 ms, environ 550 Mo pour l'API). Serveur conseillé d'après ces mesures : 2 processeurs et 2 Go de mémoire.

## Notifications : services et annonces

Facultatif. Sans ces deux réglages, rien n'est envoyé et la carte « Mes notifications » n'apparaît pas.

1. Dans le `.env` du serveur : `PUSH_PRIVATE_KEY` reçoit le résultat de `openssl rand -hex 32`, `PUSH_CONTACT` l'adresse `https://` du site.
2. Relancer l'API : `docker compose -f docker-compose.prod.yml up -d`.
3. Dans le portail, Mon agenda → « Mes notifications », cocher ce qu'on veut recevoir sur cet appareil. Sur iPhone et iPad, ouvrir d'abord Rassemble depuis l'écran d'accueil.

Garder cette clé : en changer oblige chacun à réactiver ses rappels. Le serveur doit pouvoir joindre en HTTPS les services de Google, Apple, Mozilla et Microsoft. Ils apprennent qu'un appareil reçoit un signal, jamais pourquoi : le message est une seule lettre, chiffrée.

Rappels de service : à 18 h, heure de l'église, au plus un jour en retard si le serveur était arrêté. Annonces : le premier jour où elles paraissent sur le portail, entre 9 h et 20 h, une seule fois, et une seule notification pour plusieurs annonces. Messages privés : tout de suite, à toute heure, une seule fois par conversation tant qu'elle n'a pas été ouverte. **Pas encore essayé avec un vrai envoi.**

## Sauvegarde automatique

À faire sur le serveur (Linux), une fois le site démarré :

1. Créer le dossier, hors du dépôt et réservé à cette installation : `sudo install -d -m 700 /var/backups/rassemble`.
2. Lancer une sauvegarde puis son essai, à la main :

   ```sh
   sudo deploy/sauvegarder.sh
   sudo deploy/essayer-sauvegarde.sh
   ```

3. Programmer les deux : copier `deploy/cron.example` en `/etc/cron.d/rassemble` et adapter les chemins.
4. Le lendemain, lire `/var/log/rassemble-sauvegarde.log`.

`sauvegarder.sh` écrit `rassemble-<date>T<heure UTC>Z.dump` et relit le fichier en entier. Ensuite seulement, il supprime ses sauvegardes de plus de 14 jours. Pour changer le dossier ou la durée : `BACKUP_DIR` et `BACKUP_KEEP_DAYS`.

**Place sur le disque.** Les fichiers des chants et des groupes sont dans la base : chaque sauvegarde en contient une copie. L'application en accepte 1 Go en tout ; avec 14 jours de sauvegardes, prévoir donc jusqu'à 15 Go de plus.

`essayer-sauvegarde.sh` restaure la dernière sauvegarde dans une base temporaire, compte les tables et les lignes, puis supprime cette base. Il ne touche pas à la vraie base, mais demande autant de place qu'elle sur le disque.

En cas d'échec, les scripts écrivent « ÉCHEC » dans le journal et rendent un code de sortie non nul, mais **personne n'est prévenu** : lire le journal chaque semaine tant qu'il n'y a pas d'alerte.

**Copie hors du serveur : à la charge de l'équipe.** Sans elle, perdre le serveur, c'est aussi perdre les sauvegardes. Par exemple, chaque jour, depuis une autre machine qui a accès au serveur :

```sh
rsync -a --include='rassemble-*.dump' --exclude='*' utilisateur@serveur:/var/backups/rassemble/ /chemin/des/copies/
```

Le compte utilisé doit pouvoir lire ce dossier. Ces fichiers contiennent les données des membres : les garder sur un disque chiffré, avec un accès limité, et supprimer aussi les vieilles copies.

## Reste à essayer sur un vrai serveur

- [ ] Nom de domaine, certificat HTTPS et son renouvellement.
- [ ] Construction sur le serveur (processeur, mémoire, durée).
- [ ] Redémarrage du serveur lui-même.
- [ ] Sauvegarde automatique : scripts prêts et essayés en local, à programmer sur le serveur. Copie hors du serveur : rien n'est encore en place.
- [ ] Alerte si le site tombe : rien n'est encore en place.
- [ ] Installation sur un vrai iPhone et un vrai Android.
- [ ] Coût mensuel (serveur, domaine, stockage des sauvegardes) : à noter ici.
