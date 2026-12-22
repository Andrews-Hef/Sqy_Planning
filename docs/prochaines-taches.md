# Prochaines tâches

À recopier dans l'onglet Issues, une par une. Chaque tâche tient dans une pull request vers `dev`.

**Sensible** : le responsable du dépôt relit le code, même si tout semble marcher.

## Suivi du chargement des pages

**Mission 44.** La fiche ne compte plus les services refusés. Une erreur de lecture de l’historique s’affiche dans la page qui attend les données. Si la page montre déjà le dernier résultat complet, une notification signale que l’actualisation a échoué.

Sur cinq ans de données fictives, la mission 43 avait mesuré le poids compressé suivant au démarrage d’un compte admin.

- **Inscriptions (70,7 Ko).** La page des inscrits a besoin de la liste complète pour les confirmations, la file d’attente et le CSV. Le portail a seulement besoin des inscriptions du compte. L’historique par événement convient, les totaux de places sont déjà calculés séparément.
- **Tâches (57,1 Ko).** L’accueil montre les tâches ouvertes. La page Tâches et la fiche utilisent aussi les tâches terminées. Avant de les charger à part, vérifier les avertissements de suppression et de changement de responsable.
- **Messages des groupes (46,4 Ko).** L’administration lit déjà la discussion à l’ouverture du groupe. Pour limiter aussi les messages des groupes dont on fait partie, prévoir une lecture des anciens messages dans le portail, qui n’a pas accès à la route admin.

**Mission 46.** Les inscriptions du compte et les nombres de places restent disponibles au démarrage. La page des inscrits attend la liste complète avant d’afficher les noms, la file d’attente, l’ajout et le bouton CSV. Une annulation sur un autre appareil doit aussi disparaître après actualisation. Le gain de poids reste à mesurer sur le même jeu de cinq ans.

**Mission 47.** La page Tâches et les fiches affichent les dix dernières tâches terminées, puis dix de plus par clic. Les tâches ouvertes restent toutes visibles sur ces deux écrans. Ce changement réduit le nombre de lignes affichées. Le volume de données transmis au démarrage reste inchangé.

**Mission 48.** Les tests HTTP sur base réelle créent un administrateur de test actif avec un mot de passe aléatoire. Une base de test migrée suffit, sans comptes de démonstration. Voir [les commandes de test](../README.md#tests-sur-postgresql).

## Lot 1 : avant d'entrer de vrais membres

### 1.3 Donner des droits par responsabilité (sensible)

Il n'y a que `admin` et `member`. Pour ajouter un chant, un chantre doit donc être admin, et voit alors les notes et les dons.

- [ ] Décider d'abord en groupe qui fait quoi : chants, planning, annonces, accueil, fiches.
- [ ] Un responsable modifie seulement son domaine.
- [ ] Les droits sont vérifiés côté API et testés.

### 1.5 Essayer la mise en ligne (sensible)

Déjà essayé en local, sauvegarde et restauration comprises : [mise-en-ligne.md](mise-en-ligne.md).

- [ ] Vrai serveur de test, avec les données de démonstration.
- [ ] Sauvegarde faite, puis restaurée avec succès sur ce serveur.
- [ ] Coût mensuel noté.

## Lot 2 : chants et ProPresenter

### 2.1 Essayer ProPresenter à la main (sans coder)

- [ ] Version de ProPresenter notée.
- [ ] Sur une copie de la bibliothèque, cinq chants exportés en texte : accents, refrain répété, deux langues.
- [ ] Un fichier téléchargé depuis Rassemble importé, avec ses sections.
- [ ] Les cinq chants exportés importés dans Rassemble.
- [ ] Les fichiers d'essai ne sont pas publiés dans ce dépôt : les paroles sont protégées.

### 2.4 Essayer la projection des annonces (mission 45)

- [x] Dans Annonces → Préparer la projection, choisir la date du culte. Seules les annonces acceptées pour le culte entre leur premier et leur dernier jour de diffusion sont retenues.
- [x] Copier l’aperçu ou télécharger le texte. Les champs Contact et Lien sont omis. Relire le texte libre avant de le projeter.
- [ ] Sur une copie de la bibliothèque ProPresenter, vérifier les accents et la séparation des annonces avec deux annonces fictives. Noter la version et les réglages utilisés.

### 2.5 Étudier la playlist automatique (essai)

Aucune méthode officielle n'a été trouvée pour créer une playlist depuis un autre outil. Il existe un [projet non officiel](https://github.com/greyshirtguy/ProPresenter7-Proto) qui décrit les fichiers de ProPresenter 7.

- [ ] Conclusion écrite : faisable ou non, avec quels risques.

## Décisions pour le groupe

- Membres : gardent-ils le statut (visiteur, inactif) des autres dans ce qu'ils reçoivent ?
- Dons : le module reste-t-il visible pour les admins ?
- Annonces : une personne sans compte peut-elle en proposer une ?
- Envoi des rappels : e-mail, notification ou les deux ? L'e-mail demande un service d'envoi.
- Données : combien de temps les garder, et qui répond à une demande de suppression ?
- Droits : la licence de chants couvre-t-elle le stockage des paroles pour l'équipe ?
