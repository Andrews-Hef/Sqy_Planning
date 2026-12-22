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

## Essayé en local le 21/12/2026

Sur un Mac (Docker, puce ARM), avec les données de démonstration. La base a grandi depuis (migrations et tables ajoutées) : refaire cet essai avec la version à mettre en ligne.

- [x] Construction des images, démarrage, toutes les migrations du moment appliquées sur une base vide.
- [x] Premier administrateur créé, connexion réussie.
- [x] Mise à jour avec `up -d --build` : données conservées.
- [x] Sauvegarde, destruction de la base, restauration : toutes les tables ont un contenu identique.
- [x] Restauration d'une sauvegarde plus ancienne que le schéma : la migration manquante est appliquée au démarrage.
- [x] Arrêt brutal de l'API, arrêt de la base, redémarrage complet : le service revient seul, sans perte.
- [x] Portail installable selon Chrome, page « pas de connexion », passage à une nouvelle version.

Corrigé pendant l'essai :

- L'ancienne commande de restauration (`pg_restore --clean`) échouait avec une sauvegarde plus ancienne que le schéma, et l'API ne redémarrait plus.
- Après une mise à jour, le navigateur pouvait garder l'ancienne page, ou garder un an une mauvaise réponse pour un fichier disparu.
- Le réglage `APP_TIME_ZONE` n'était pas transmis à l'API.

Mémoire utilisée au repos : environ 170 Mo pour les trois conteneurs. La construction des images en demande bien plus (non mesuré).

## Reste à essayer sur un vrai serveur

- [ ] Nom de domaine, certificat HTTPS et son renouvellement.
- [ ] Construction sur le serveur (processeur, mémoire, durée).
- [ ] Redémarrage du serveur lui-même.
- [ ] Sauvegarde automatique et copie hors du serveur : rien n'est encore en place.
- [ ] Alerte si le site tombe : rien n'est encore en place.
- [ ] Installation sur un vrai iPhone et un vrai Android.
- [ ] Coût mensuel (serveur, domaine, stockage des sauvegardes) : à noter ici.
