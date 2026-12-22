# Prochaines tâches

À recopier dans l'onglet Issues, une par une. Chaque tâche tient dans une pull request vers `dev`.

**Sensible** : le responsable du dépôt relit le code, même si tout semble marcher.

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
