# Mise en ligne

Les commandes exactes sont dans le [README](../README.md#déployer-sur-un-serveur-docker--caddy).

## Étapes

1. Choisir un serveur Linux avec Docker et Caddy, et un nom de domaine qui pointe vers lui.
2. Cloner le dépôt, copier `.env.production.example` en `.env`, remplir les trois secrets (le mot de passe de la base et les deux `JWT_…_SECRET`).
3. Démarrer : `docker compose -f docker-compose.prod.yml up -d --build`.
4. Ajouter le site au Caddy du serveur (modèle : `deploy/Caddyfile.example`), qui obtient le certificat HTTPS.
5. Créer le premier administrateur, se connecter, renseigner l'église.
6. Faire une sauvegarde, la restaurer, vérifier. **Ensuite seulement**, entrer de vraies personnes.
7. Programmer une sauvegarde chaque jour, copiée hors du serveur.

Garder une copie du `.env` en lieu sûr, hors du dépôt.

## Essayé en local le 23/12/2026

Sur un Mac (Docker, puce ARM), avec des données de démonstration. Version essayée : `dev` à `88ee698` (rôles délégués compris), installée d'abord dans sa version de la veille (`7d52a47`), puis mise à jour. Refaire l'essai si de nouvelles migrations arrivent avant la mise en ligne.

- [x] Construction des images, démarrage sur une base vide, toutes les migrations appliquées.
- [x] Premier administrateur créé, connexion réussie, mauvais mot de passe refusé.
- [x] Mise à jour avec `up -d --build` : la migration des rôles s'applique, les autres tables ont un contenu identique.
- [x] Sauvegarde, destruction de la base, restauration : les 54 tables ont un contenu identique.
- [x] Sauvegarde de la veille restaurée sur la nouvelle version : la migration manquante est appliquée au démarrage, données identiques.
- [x] Arrêt de l'API et de la base, puis extinction complète : le service revient, les données restent.
- [x] Rôles : droit donné, limité à son domaine, puis retiré ; la session ouverte est coupée à chaque changement.
- [x] Mise à jour en direct entre deux comptes à travers Caddy. Aucune erreur dans les journaux de l'API et de Caddy.

Après `docker kill`, Docker ne relance pas l'API : il considère l'arrêt comme voulu. La relancer avec `up -d`. Si l'API s'arrête d'elle-même, elle redémarre seule.

Mémoire utilisée au repos : environ 165 Mo pour les trois conteneurs. La construction des images en demande bien plus (non mesuré).

Non revérifié ce jour-là, essayé le 21/12 avec Chrome : portail installable, page « pas de connexion », passage à une nouvelle version.

Corrigé pendant l'essai du 21/12 :

- L'ancienne commande de restauration (`pg_restore --clean`) échouait avec une sauvegarde plus ancienne que le schéma, et l'API ne redémarrait plus.
- Après une mise à jour, le navigateur pouvait garder l'ancienne page, ou garder un an une mauvaise réponse pour un fichier disparu.
- Le réglage `APP_TIME_ZONE` n'était pas transmis à l'API.

## Reste à essayer sur un vrai serveur

- [ ] Nom de domaine, certificat HTTPS et son renouvellement.
- [ ] Construction sur le serveur (processeur, mémoire, durée).
- [ ] Redémarrage du serveur lui-même.
- [ ] Sauvegarde automatique et copie hors du serveur : rien n'est encore en place.
- [ ] Alerte si le site tombe : rien n'est encore en place.
- [ ] Installation sur un vrai iPhone et un vrai Android.
- [ ] Coût mensuel (serveur, domaine, stockage des sauvegardes) : à noter ici.
