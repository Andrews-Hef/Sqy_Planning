# Priorités

Liste établie par le groupe en décembre 2026, à partir d'une comparaison de Planning Center et de B1 Church (92 fonctions). L'état a été relevé dans le code de la branche `dev` le 21/12/2026, sans essayer l'application. Les lignes des fonctions ajoutées ensuite ont été mises à jour et essayées, en admin et en membre, avec les données de démonstration.

**Mettre à jour ce fichier dans la même pull request que la fonction.**

- **Fait** : présent dans le code.
- **Partiel** : une base existe, il manque quelque chose.
- **À faire** : pas encore commencé.

[Demandes aux départements](demandes-departements.md) · Mission 54. Les circuits sont configurables. Les équipes choisissent leurs destinataires avant activation.

## Ordre proposé

| Lot | Contenu | Pourquoi dans cet ordre |
|---|---|---|
| 1. Avant les vrais membres | Dons par SumUp, données visibles par les membres, droits par responsabilité, import des fiches | Difficile à corriger une fois les vraies données entrées |
| 2. Chants et ProPresenter | Strophes, reprise des chants, export des paroles | C'est le gain de temps le plus attendu par les chantres |
| 3. Annonces | Formulaire, validation, affichage dans le portail | Remplace les demandes reçues par e-mail et SMS |
| 4. Rappels et planning | E-mails ou notifications, vue de plusieurs semaines, agenda externe | Évite les relances à la main |
| 5. Le reste | Page vitrine, calendrier des groupes, formulaires libres | Utile, mais rien ne bloque sans |

Le point complet (fait, commencé, reste à faire) est en tête de [prochaines-taches.md](prochaines-taches.md#où-on-en-est-24-décembre-2026).

## Solidité

Contrôlé en décembre 2026, avec des données inventées :

- **Sécurité :** droits vérifiés route par route et par contenu, cinq défauts corrigés.
- **Vitesse :** avec cinq ans de données et 600 fiches, toutes les lectures de l'API répondent en moins de 0,2 s sur la machine d'essai.
- **Imports :** 1 000 fiches ou 100 chants d'un coup, dans une base déjà remplie. Un envoi répété après une coupure ne crée rien en double.
- **Tests :** GitHub lance aussi ceux qui ont besoin d'une base, la mise à jour d'anciennes données et les parcours essentiels.
- **Écrans :** dix droits délégués, clavier, saisies gardées et petits écrans vérifiés.
- **Pas encore essayé :** vrai serveur, vrais téléphones, Safari et Firefox, lecteur d'écran.

## 1. Tout de suite (38)

| Module | Fonction | État | Ce qui manque ou à savoir |
|---|---|---|---|
| Personnes | Fiches des membres et des foyers | Fait | Un foyer par personne, visible des admins seulement. « Fois au service » et la liste passée excluent les refus et incluent les affectations en attente |
| Personnes | Import et export des données | Fait | Fichier Excel (.xlsx) ou CSV, 1 000 fiches au plus par import. Les doublons probables sont ignorés sauf accord. Adresse e-mail vérifiée à la saisie et à l'import. Foyers compris : en cas de même nom, l'aperçu demande lequel. Copie de tableur et titres courants reconnus ; colonnes et téléphones incertains signalés. À essayer avec un vrai tableur du groupe |
| Personnes | Formulaires personnalisés | Fait | Il faut un compte. Ni pièce jointe, ni e-mail, ni formulaire public |
| Cultes | Équipes, postes et responsables | Fait | Deux responsables ne s'effacent plus leurs changements ; une suppression annonce ce qu'elle efface |
| Cultes | Planning des bénévoles par date | Fait | |
| Cultes | Vue de plusieurs semaines en une grille | Fait | 4, 8 ou 12 semaines |
| Cultes | Dates d'indisponibilité | Fait | Le responsable du planning les lit, motif compris, sans les modifier |
| Cultes | Réponse accepter ou refuser | Fait | |
| Cultes | Rappels automatiques aux bénévoles | En partie | Notifications faites, à essayer sur de vrais téléphones ; e-mails : service d'envoi à choisir |
| Cultes | Alerte sur les postes vides et les conflits | Fait | |
| Cultes | Déroulé du culte, élément par élément | Fait | Posture, rôles, contenu rempli par la personne concernée |
| Cultes | Besoins techniques et vidéos à projeter | Fait | Liens ou description ; les vidéos ne sont pas envoyées dans l'application |
| Cultes | Modèles réutilisables | Fait | Pour le déroulé ; trame du sabbat fournie |
| Cultes | Catégorie des types de culte | Fait | Couleur et nom dans l'agenda |
| Chants | Bibliothèque de chants | Fait | |
| Chants | Reprise des chants déjà présents dans ProPresenter | Partiel | Import de fichiers .txt, 100 à la fois. Titres « Refrain (x2) » ou « Couplet 1 (FR) » reconnus. À essayer avec de vrais fichiers sortis de ProPresenter |
| Chants | Création d'un chant complet | Fait | Titre et au moins une section (couplet, refrain, pont…). Un chant déjà présent est signalé |
| Chants | Arrangements, tonalités et transposition | Fait | Plusieurs arrangements par chant, tonalité du jour, grille transposable en Do Ré Mi ou C D E |
| Chants | Fichiers audio et partitions pour répéter | Fait | Par chant : 10 liens nommés et 10 fichiers (PDF, MP3, M4A, 15 Mo au plus), lus par l'équipe du jour |
| Chants | Envoi du déroulé et des chants vers ProPresenter | Partiel | Export en texte ou ZIP. [Création automatique d’une playlist](playlist-propresenter.md) possible pour les présentations existantes, à tester puis à développer. Essai d’import des paroles à faire (tâche 2.1) |
| Groupes | Création et gestion de groupes | Fait | |
| Groupes | Calendrier du groupe et réponses de présence | Fait | Seuls le responsable et les admins voient les noms |
| Agenda | Suivi des présences | Fait | |
| Agenda | Calendrier commun | Fait | |
| Agenda | Synchronisation avec un agenda externe | Fait | Adresse secrète par personne, en lecture seule. À essayer avec Google, Apple et Outlook une fois en ligne |
| Agenda | Inscription aux événements | Fait | Les places sont comptées dès le départ. La liste complète se charge à l’ouverture de l’événement dans l’administration. [Mesure sur cinq ans de données fictives](prochaines-taches.md#mission-49--inscriptions-au-démarrage) |
| Communication | E-mails aux membres et modèles | À faire | |
| Communication | Notifications sur téléphone | En partie | Services, nouvelles annonces et messages privés, au choix de chacun. À essayer sur de vrais téléphones |
| Communication | Annonces dans le portail et sur le site | Fait | Portail : réunies avec les événements dans « Actualités », passées sur demande, nouveautés signalées. Page publique : entre les dates choisies, si l'option est cochée |
| Portail | Demandes à un ou plusieurs départements | Fait | [Réglages et suivi](demandes-departements.md), décisions par volet, agenda et historique. Les modèles sont en brouillon. |
| Communication | Préparer les annonces de la semaine | Fait | Sélection par jour et support. Synthèse à copier et liste séparée des annonces à relire. |
| Communication | Formulaire pour proposer une annonce | Fait | Il faut un compte. Pas d'image pour l'instant. Le responsable accepte ou refuse exactement ce qu'il a lu : si l'annonce a changé entre-temps, l'application lui montre la nouvelle version |
| Portail | Application pour les membres | Fait | S'installe depuis le navigateur, en HTTPS. À essayer sur un vrai iPhone et un vrai Android |
| Portail | Page vitrine avec les liens vers SumUp et les autres sites | Fait | Adresse /bienvenue, désactivée par défaut |
| Général | Interface en français | Fait | |
| Général | Rôles et droits d'accès | Fait | [Rôles cumulables configurables dans Réglages](roles-et-permissions.md), dix domaines. L’accès complet et les fonctions sensibles restent réservés aux super-administrateurs, qui peuvent voir l'application comme un membre, en lecture seule |
| Général | Outils RGPD | Partiel | Coordonnées masquées et suppression possibles. Étiquettes, genre, date d'arrivée et statut ne sont plus envoyés aux simples membres. L'export des données d'une personne est fait. Les fiches sans activité depuis 3 ans sont signalées, jamais effacées toutes seules. Manque la durée de conservation du journal et des sauvegardes, à décider |
| Général | Hébergement sur son propre serveur | Fait | Images Docker prêtes, sauvegarde automatique et restauration essayées en local. Restent un vrai serveur et une copie des sauvegardes ailleurs ([étapes](mise-en-ligne.md)) |

## 2. Ensuite (34)

| Module | Fonction | État |
|---|---|---|
| Personnes | Champs personnalisés sur les fiches | Fait (admin) : un ou plusieurs choix possibles ; aussi dans l'import, l'export et les critères des listes |
| Réglages | Listes déroulantes modifiables (statuts, catégories d'événements, types de groupes) | Fait (super-administrateurs) |
| Personnes | Listes enregistrées à partir de critères | Fait (admin) : statut, étiquettes, ville, groupe, équipe, âge, arrivée, coordonnées manquantes, foyer, champs personnalisés |
| Personnes | Fusion des fiches en double | Fait |
| Personnes | Notes de suivi pastoral | Fait : notes datées, lues par les seuls comptes autorisés un par un |
| Personnes | Parcours de suivi (nouveau visiteur, adhésion) | Fait : étapes, délai conseillé, responsable. Aucun rappel envoyé |
| Personnes | Automatisations (message de bienvenue, tâche créée) | En partie : une tâche se crée pour un visiteur, un nouveau membre ou une réponse à un formulaire. Message de bienvenue : attend le choix pour les e-mails |
| Personnes | Annuaire consultable par les membres | Fait : chacun choisit d'y figurer et ce qu'il montre |
| Personnes | Demander un compte soi-même | Fait : désactivé au départ, chaque demande est validée par un super-administrateur. Aucun e-mail n'est envoyé ni vérifié |
| Personnes | Statistiques sur la communauté | Fait (admin) : totaux seulement, sans courbe des anciens statuts |
| Cultes | Affectation automatique des bénévoles | Fait : proposition à valider par un admin ou un responsable du planning |
| Cultes | Préférences (fréquence, horaires, en famille) | Fait : fréquence, types de culte, moments de la journée et « en famille », pris en compte dans la proposition d'affectations |
| Cultes | Inscription libre sur les postes ouverts | Fait |
| Cultes | Suivi du déroulé en direct | Fait : le jour du culte, mené par qui peut le modifier. À essayer pendant un vrai culte |
| Cultes | Annonces à projeter pendant le culte (ProPresenter) | Partiel : aperçu, copie et fichier texte par date du culte. Import dans ProPresenter à essayer |
| Chants | Rapport d'utilisation des chants (CCLI) | Fait |
| Groupes | Recherche de groupe et demande pour rejoindre | Fait |
| Groupes | Discussion de groupe | Fait. Le portail affiche le dernier message et charge la [discussion complète](prochaines-taches.md#mission-51--discussions-des-groupes-à-la-demande) à l’ouverture du groupe. |
| Groupes | Partage de fichiers et de liens | Fait : 20 liens et 20 fichiers par groupe (PDF, MP3, M4A, 15 Mo au plus) |
| Groupes | Groupes confidentiels | Fait |
| Portail | Messages privés entre deux personnes | Fait : entre adultes, avec blocage et signalement. Les administrateurs ne lisent que les messages signalés ([qui lit quoi](roles-et-permissions.md#messages-privés--qui-lit-quoi)). Durée de conservation à décider |
| Agenda | Comptage simple, sans noms | Fait |
| Agenda | Sortie sécurisée des enfants | Fait : code remis au parent à l'arrivée, demandé à la sortie. Pas d'étiquette à imprimer |
| Agenda | Réservation de salles et de matériel | Fait |
| Agenda | Demandes d'événement avec validation | Fait |
| Agenda | Détection des doubles réservations | Fait |
| Agenda | Import de plusieurs événements | Fait : fichier Excel ou CSV, doublons signalés. Ni salle réservée ni inscription ouverte. À essayer avec un vrai programme |
| Agenda | Événements sur plusieurs jours | Fait : un événement par jour, inscription aux jours de son choix, modification d'un jour ou de tous ceux à venir |
| Agenda | Places limitées et liste d'attente | Fait |
| Agenda | Répartition des inscrits par bus, chambre ou table | Fait : à la main ou automatique, foyers gardés ensemble ; chacun peut voir sa place. À essayer pour une vraie sortie |
| Général | Tâches à faire et tableau de bord | Fait (admin). Tâches ouvertes au démarrage. Les [tâches terminées](prochaines-taches.md#mission-50--tâches-terminées-à-la-demande) se chargent à la demande et s’affichent par dix. Les avertissements de suppression et de retrait les incluent. Sans rappel ni répétition |
| Général | Journal des modifications | Fait |
| Général | API pour connecter d'autres outils | Fait en lecture seule : clés d'accès dédiées (Réglages) pour les événements, les cultes et les annonces du site, [sans rien de l'annuaire](roles-et-permissions.md#connecter-un-autre-outil). Écrire depuis un autre outil n'est pas prévu |
| Général | Connexion à un assistant IA | À faire |

## 3. Un jour (20)

- **Cultes et chants :** lecteur de répétition, partitions annotables, import depuis PraiseCharts, import depuis SongSelect.
- **Groupes et accueil :** suivi de la vitalité des groupes, borne d'arrivée sur tablette, préparation de l'arrivée depuis le téléphone, impression d'étiquettes, SMS d'urgence aux parents, capacité des salles et ratio d'encadrement, vérification des antécédents des bénévoles.
- **Communication et site :** SMS, site complet avec son propre domaine, blog.
- **Prédications :** bibliothèque, diffusion en direct, podcast, notes à compléter, Bible et verset du jour.
- **Général :** plusieurs sites ou campus.

## Non retenu (8)

Pas de paiement dans l'application : les dons passent par un lien SumUp et la trésorerie fait son suivi à part.

Sont donc écartés : dons en ligne, saisie des espèces et des chèques, campagnes et promesses, relevés annuels, rapports sur les dons, export QuickBooks, paiement des inscriptions, tarifs par catégorie.

Le lien SumUp se règle dans Réglages. Un membre ne peut plus enregistrer de don ; sans lien, l'onglet Don est masqué, et son historique avec.

**Décidé :** le module Dons a son propre droit, donné compte par compte.
