# Prochaines tâches

À recopier dans l'onglet Issues, une par une. Chaque tâche tient dans une pull request vers `dev`.

**Sensible** : le responsable du dépôt relit le code, même si tout semble marcher.

## Lot 1 : avant d'entrer de vrais membres

### 1.1 Remplacer le don simulé par un lien SumUp (sensible)

Aujourd'hui, un membre peut remplir « Faire un don » dans le portail. Rien n'est débité, mais un don est enregistré dans la base.

- [ ] Le lien SumUp se règle dans Réglages.
- [ ] Le portail affiche ce lien à la place du formulaire. Sans lien réglé, l'onglet Don est masqué.
- [ ] Un membre ne peut plus créer un don, même en appelant l'API directement.
- [ ] Le groupe a décidé si le module Dons reste visible pour les admins.

Fichiers : `apps/web/src/portal/PortalGive.tsx`, `PortalHome.tsx`, `PortalLayout.tsx`, `apps/api/src/giving/`, `apps/api/src/organization/`.

### 1.2 Ne montrer aux membres que le nécessaire (sensible)

`toPublicPerson` masque déjà les coordonnées, la date de naissance et les notes. Le statut (visiteur, inactif), les étiquettes, le genre et la date d'arrivée sont encore envoyés à tous les membres connectés. Le statut est montré volontairement, d'après le commentaire du code : à confirmer en groupe.

- [ ] Le groupe a choisi ce qu'un membre peut voir des autres.
- [ ] Le reste n'est plus envoyé aux membres, sauf sur leur propre fiche.
- [ ] Un test automatique le vérifie.
- [ ] Le portail fonctionne toujours.

Fichiers : `apps/api/src/common/mappers.ts`, `apps/api/src/__tests__/access.spec.ts`.

### 1.3 Donner des droits par responsabilité (sensible)

Il n'y a que `admin` et `member`. Pour ajouter un chant, un chantre doit donc être admin, et voit alors les notes et les dons.

- [ ] Décider d'abord en groupe qui fait quoi : chants, planning, annonces, accueil, fiches.
- [ ] Un responsable modifie seulement son domaine.
- [ ] Les droits sont vérifiés côté API et testés.

### 1.4 Importer les fiches depuis un tableur (sensible)

- [ ] Import d'un fichier CSV avec aperçu avant validation.
- [ ] Les doublons probables sont signalés, rien n'est écrasé sans accord.
- [ ] Les accents et les dates françaises sont bien lus.

### 1.5 Essayer la mise en ligne (sensible)

- [ ] Serveur de test avec les données de démonstration.
- [ ] Sauvegarde faite, puis restaurée avec succès.
- [ ] Coût mensuel noté.

## Lot 2 : chants et ProPresenter

### 2.1 Essayer ProPresenter à la main (sans coder)

- [ ] Version de ProPresenter notée.
- [ ] Sur une copie de la bibliothèque, cinq chants exportés en texte : accents, refrain répété, deux langues.
- [ ] Un fichier texte importé, avec un nom de section avant chaque strophe.
- [ ] Les fichiers d'essai ne sont pas publiés dans ce dépôt : les paroles sont protégées.

### 2.2 Structurer les paroles en strophes

- [ ] Un chant est fait de sections nommées : couplet 1, refrain, pont…
- [ ] Titre et au moins une section sont obligatoires pour un nouveau chant.
- [ ] Une recherche signale un chant déjà présent avant d'en créer un autre.
- [ ] Les chants déjà enregistrés restent lisibles.

Fichiers : `apps/api/prisma/schema.prisma`, `apps/api/src/services/songs.controller.ts`, `apps/web/src/modules/services/SongsPage.tsx`, `packages/shared`.

### 2.3 Télécharger les paroles d'une célébration

Dépend de 2.1 et 2.2.

- [ ] Un bouton sur le plan télécharge un fichier texte par chant, numéroté dans l'ordre du déroulé.
- [ ] Les fichiers s'importent dans ProPresenter avec leurs sections.
- [ ] Un chant sans paroles est signalé.

### 2.4 Reprendre les chants de ProPresenter

Dépend de 2.1 et 2.2.

- [ ] Import de plusieurs fichiers texte, avec aperçu et détection des doublons.

### 2.5 Étudier la playlist automatique (essai)

Aucune méthode officielle n'a été trouvée pour créer une playlist depuis un autre outil. Il existe un [projet non officiel](https://github.com/greyshirtguy/ProPresenter7-Proto) qui décrit les fichiers de ProPresenter 7.

- [ ] Conclusion écrite : faisable ou non, avec quels risques.

## Lot 3 : annonces

### 3.1 Proposer une annonce depuis le portail

- [ ] Formulaire : titre, texte, date et heure, lieu, public concerné, personne à contacter, lien, dates de diffusion, où la diffuser (culte, portail, site).
- [ ] La personne voit l'état de sa demande : reçue, acceptée, refusée.
- [ ] Décider si une personne sans compte peut aussi proposer une annonce.

L'image viendra plus tard : l'application n'enregistre pas encore de fichiers.

### 3.2 Traiter les annonces

- [ ] Les responsables voient les demandes au même endroit, les corrigent, les acceptent ou les refusent.
- [ ] Le texte se copie en un clic.

### 3.3 Afficher les annonces acceptées

- [ ] Elles apparaissent sur l'accueil du portail, seulement entre les dates de diffusion.

## Décisions pour le groupe

- Envoi des rappels : e-mail, notification ou les deux ? L'e-mail demande un service d'envoi.
- Données : combien de temps les garder, et qui répond à une demande de suppression ?
- Droits : la licence de chants couvre-t-elle le stockage des paroles pour l'équipe ?
