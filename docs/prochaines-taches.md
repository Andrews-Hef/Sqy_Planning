# Prochaines tâches

À recopier dans l'onglet Issues, une par une. Chaque tâche tient dans une pull request vers `dev`.

**Sensible** : le responsable du dépôt relit le code, même si tout semble marcher.

## Où on en est (2 janvier 2027)

Sur les 72 fonctions des deux premières listes des [priorités](priorites.md), **63 sont faites, 7 partielles et 2 à faire**. Le travail réuni dans la [proposition 58](https://github.com/Andrews-Hef/Sqy_Planning/pull/58) et le nouveau style (60 et 62) sont dans `dev`, comme les propositions 63 à 75 et 77 : décisions du groupe, droit pour les dons, foyers à l'import, fiches sans activité, rappels, heures du sabbat, encart et page Annonces des membres, suivi pastoral, notifications, annuaire, automatisations, fichiers et sortie des enfants.

### Fait

- [x] Personnes : fiches, foyers, import et export, champs personnalisés, listes, fusion des doublons, parcours, statistiques.
- [x] Cultes : équipes, planning, grille sur plusieurs semaines, déroulé et modèles, indisponibilités, préférences des bénévoles, proposition d'affectations, suivi du déroulé en direct.
- [x] Chants : bibliothèque, arrangements et tonalités, import et export des paroles en texte, rapport CCLI.
- [x] Groupes et agenda : rencontres, discussions, salles et matériel, inscriptions avec liste d'attente, répartition des inscrits, présences, agenda externe.
- [x] Annonces : proposition, validation, portail (en cours, à venir, passées), page publique, synthèse de la semaine.
- [x] Demandes aux départements : prêtes à essayer, circuits désactivés tant que les équipes n'ont pas choisi leurs destinataires.
- [x] Droits : dix domaines à donner à un responsable, deux passes de sécurité, « Voir comme » en lecture seule.
- [x] Notes de suivi pastoral : datées, lues par les seuls comptes autorisés un par un.
- [x] API pour d'autres outils : clés d'accès en lecture seule pour les événements, les cultes et les annonces du site. À essayer avec le vrai site de l'église.
- [x] Messages privés : entre deux adultes, avec blocage et signalement. Les administrateurs ne lisent que les messages signalés.
- [x] Annuaire des membres : personne n'y figure sans l'avoir choisi, réservé aux majeurs.
- [x] Solidité : pas d'écrasement entre deux personnes, pas de doublon après une coupure, dimanche simulé avec 300 téléphones.
- [x] Mise en ligne : installation, mise à jour, sauvegarde et restauration essayées en local.

### Commencé, à compléter

- [ ] Automatisations : tâches créées toutes seules, faites. Message de bienvenue : attend le choix pour les e-mails.
- [ ] ProPresenter : reprise des chants, envoi du déroulé et projection des annonces. Les fichiers sont prêts, l'essai dans le logiciel reste à faire ([2.1](#21-essayer-propresenter-à-la-main-sans-coder) et [2.4](#24-essayer-la-projection-des-annonces-mission-45)).
- [ ] Données personnelles : fiches sans activité depuis 3 ans signalées ; durée de garde du journal, des messages privés et des sauvegardes à décider.

### Reste à faire

**1. Le groupe**

- [x] Accepter la proposition 58, qui contenait les propositions 30 à 57.
- [x] Relire et accepter les propositions 63 à 70.
- [x] Relire et accepter les propositions 71 à 75 puis 77 : suivi pastoral, notifications, annuaire, automatisations, fichiers, sortie des enfants.
- [ ] Avant la mise à jour : une sauvegarde. Après : donner les droits « Dons » et « Suivi pastoral » aux bonnes personnes.
- [ ] Répondre aux questions restantes de [Décisions pour le groupe](#décisions-pour-le-groupe).
- [ ] Choisir les responsables réels et leurs droits.
- [ ] Rendre obligatoires les tests sur la base avant d'accepter une proposition.

**2. Les essais en vrai**

- [ ] Installer un [serveur de test](mise-en-ligne.md#reste-à-essayer-sur-un-vrai-serveur), avec HTTPS et sauvegarde programmée, copiée ailleurs.
- [ ] Vrai iPhone, vrai Android, Safari, Firefox et lecteur d'écran.
- [ ] Suivi en direct pendant un vrai culte : deux téléphones, écran allumé, coupure du réseau.
- [ ] ProPresenter, lien SumUp, vrai tableur du groupe, agendas Google, Apple et Outlook.

**3. Le développement**

- [x] Design des écrans : une couleur par rubrique, sur toutes les pages.
- [x] Rappels aux bénévoles par notification, activés par chacun sur son appareil (Portail, Mon agenda).
- [x] Notifications des nouvelles annonces, au choix de chacun.
- [x] Portail : « Mon agenda » réunit ce à quoi chacun s'est engagé, « Actualités » réunit annonces et événements. Une annonce peut être reliée à un événement, ou être un sujet de prière.
- [ ] Rappels par e-mail : service d'envoi à choisir.
- [ ] Ajustements qui dépendent des réponses du groupe.
- [x] Automatisations, fichiers des chants et des groupes, sortie sécurisée des enfants.
- [x] Import des personnes et des événements directement depuis un fichier Excel (.xlsx), 1 000 lignes à la fois. À essayer avec le vrai tableau de l'église.
- [x] [Événements sur plusieurs jours](#événements-sur-plusieurs-jours), avec inscription jour par jour (« 10 jours de prière »).
- [ ] [Import de plusieurs événements d'un coup](#import-de-plusieurs-événements).
- [ ] Plus tard : assistant IA.

**4. Avant l'ouverture**

- [ ] Faire essayer 3 ou 4 personnes avec des données fictives.
- [ ] Restaurer une sauvegarde sur le serveur, puis seulement entrer les vrais membres.

Le détail de chaque point est dans la suite de ce fichier.

## Suivi du chargement des pages

**Mission 44.** La fiche ne compte plus les services refusés. Une erreur de lecture de l’historique s’affiche dans la page qui attend les données. Si la page montre déjà le dernier résultat complet, une notification signale que l’actualisation a échoué.

Sur cinq ans de données fictives, la mission 43 avait mesuré le poids compressé suivant au démarrage d’un compte admin.

- **Inscriptions (70,7 Ko).** La page des inscrits a besoin de la liste complète pour les confirmations, la file d’attente et le CSV. Le portail a seulement besoin des inscriptions du compte. L’historique par événement convient, les totaux de places sont déjà calculés séparément.
- **Tâches (57,1 Ko).** L’accueil montre les tâches ouvertes. La page Tâches et la fiche utilisent aussi les tâches terminées. La mission 50 les charge à part et vérifie les avertissements de suppression et de changement de responsable.
- **Messages des groupes (46,4 Ko).** La mission 51 limite le démarrage au dernier message de chaque groupe rejoint. Le portail charge la discussion à l’ouverture du groupe.

**Mission 46.** Les inscriptions du compte et les nombres de places restent disponibles au démarrage. La page des inscrits attend la liste complète avant d’afficher les noms, la file d’attente, l’ajout et le bouton CSV. Une annulation sur un autre appareil doit aussi disparaître après actualisation. La mission 49 mesure le gain sur un nouveau jeu de cinq ans.

**Mission 47.** La page Tâches et les fiches affichent les dix dernières tâches terminées, puis dix de plus par clic. Les tâches ouvertes restent toutes visibles sur ces deux écrans. Ce changement réduit le nombre de lignes affichées. À ce stade, le volume transmis au démarrage restait inchangé.

**Mission 48.** Les tests HTTP sur base réelle créent un administrateur de test actif avec un mot de passe aléatoire. Une base de test migrée suffit, sans comptes de démonstration. Voir [les commandes de test](../README.md#tests-sur-postgresql).

### Mission 49 — Inscriptions au démarrage

Dans cet essai, la réponse initiale de l’API pour un administrateur pèse **81 106 octets de moins après compression gzip** (79,2 Kio). Les listes complètes restent accessibles à l’ouverture des événements.

| Mesure | Avant la mission 46 | Après |
|---|---:|---:|
| Inscriptions dans la réponse initiale | 2 400 | 8 |
| Réponse complète en JSON, octets | 621 719 | 79 034 |
| Réponse complète en gzip, octets | 91 891 | 10 785 |
| Tableau des inscriptions seul en gzip, octets | 81 337 | 574 |

**Conditions de l’essai.** Nous n’avons pas retrouvé le jeu de la mission 43. Le nouvel échantillon isole les inscriptions, sans cultes ni autres historiques. Il comprend 300 fiches, un compte administrateur et un événement par mois de janvier 2022 à décembre 2026. Chaque événement compte 35 inscriptions confirmées et 5 en attente, avec une place par inscription et aucune réponse libre. L’admin est inscrit huit fois.

**Vérification.** Comparaison du résultat de `BootstrapService.load` (route `GET /api/bootstrap`) avant la [PR #21](https://github.com/Andrews-Hef/Sqy_Planning/pull/21) (`e5ff814`) et sur `2b5b766`, avec la même base et le même compte. Mesure du JSON UTF-8 avec `JSON.stringify`, puis `gzipSync` par défaut sous Node 24. Tous les autres champs sont identiques. Pour chacun des 60 événements, la liste à la demande correspond à l’ancienne liste filtrée, dans le même ordre, avec les mêmes totaux de places.

Ces chiffres concernent le chargement initial de ce scénario. Ils ne mesurent ni le temps d’affichage ni le trafic lors de la consultation des listes. Ils ne sont pas directement comparables aux 70,7 Ko de la mission 43.

### Mission 50 — Tâches terminées à la demande

L’accueil admin reçoit les tâches ouvertes. La page Tâches, les fiches et les Réglages demandent la liste entière à l’ouverture. Les avertissements avant suppression d’une fiche, retrait d’un accès ou du rôle administrateur incluent les tâches terminées. En cas de panne, les tâches déjà reçues restent visibles et les actions concernées attendent une actualisation réussie. Le bouton « Réessayer » relance la lecture.

**Mesure sur données fictives.** Au jeu de la mission 49, nous avons ajouté 20 tâches par mois pendant cinq ans, toutes confiées au même compte et réparties entre les 300 fiches. Les 1 140 premières sont terminées. Les 60 autres restent ouvertes. Les titres sont numérotés et les descriptions vides.

| Réponse de l’API | Tâches | JSON en octets | Gzip en octets |
|---|---:|---:|---:|
| Démarrage avant la mission 50 (`0194edb`) | 1 200 | 404 566 | 77 092 |
| Démarrage après | 60 | 93 313 | 13 800 |
| Liste complète à la demande | 1 200 | 325 544 | 66 273 |

Le démarrage économise **63 292 octets après compression** sur cet échantillon. Une visite de la page Tâches, d’une fiche ou des Réglages entraîne ensuite un téléchargement supplémentaire, y compris les tâches ouvertes. La liste complète correspond à celle d’avant dans le même ordre. Les autres données de démarrage sont identiques. Même méthode de mesure que pour la mission 49.

**À vérifier en cas de modification.** Supprimer une tâche depuis l’accueil et ouvrir aussitôt la liste. Rouvrir une tâche et revenir à l’accueil. Une réponse tardive ne doit pas annuler le changement. Sur une fiche dont seules des tâches terminées dépendent, vérifier les deux nombres dans la confirmation de suppression, puis annuler.

### Mission 51 — Discussions des groupes à la demande

« Mes groupes » conserve le dernier message de chaque groupe rejoint. À l’ouverture, le portail charge la discussion complète, avec un bouton « Réessayer » en cas d’échec. La lecture vérifie l’appartenance au groupe, y compris pour un administrateur qui utilise le portail. La page d’administration garde sa propre lecture des messages et des rencontres.

**Mesure sur données fictives.** Au jeu de la mission 49, sans les tâches de l’essai précédent, nous avons ajouté cinq groupes confidentiels avec les deux mêmes participants. De janvier 2022 à décembre 2026, ils ont écrit 40 messages courts et numérotés par mois au total, soit 480 par groupe. Comparaison de `BootstrapService.load` sur `632d483` et après la modification, avec un profil administrateur et un profil membre. Même méthode de compression que pour la mission 49.

| Réponse initiale | Avant, en octets gzip | Après, en octets gzip |
|---|---:|---:|
| Administrateur | 85 981 | 11 295 |
| Membre | 85 574 | 10 888 |

Chaque réponse contient **5 messages au lieu de 2 400**. Les autres données sont identiques. Ouvrir les cinq discussions dans le portail ajoute 71 255 octets compressés au total. Chaque liste contient les mêmes messages dans le même ordre qu’avant. Ces mesures concernent les réponses de l’API. Le trafic réel dépend des groupes visités et des actualisations.

**À vérifier en cas de modification.** Ouvrir deux groupes successivement, envoyer un message pendant une actualisation et vérifier l’aperçu au retour. Vérifier qu’un départ retire la discussion, y compris si la page se ferme pendant la lecture. Un ancien message ne doit ni réapparaître après suppression, ni être compté deux fois après confirmation d’envoi.

### Mission 68 — Cinq ans d’usage pour 600 fiches

Essai sur données inventées : 600 fiches, 300 comptes, 107 000 présences, 30 000 messages, 15 000 dons, 167 000 lignes de journal.

- [x] Proposition d’affectations : environ 1,8 s avant, 0,06 s après, avec les mêmes réponses. La création répétée d’un format de date prenait l’essentiel du temps.
- [x] Toutes les autres lectures de l’API répondent en moins de 0,2 s sur la machine d’essai. Aucun index ajouté : le plus utile gagnait 2 ms.
- [x] Démarrage d’un admin (mission 69) : les suivis finis et les anciennes annonces se lisent à la demande. 2 750 Ko avant, 1 214 Ko après sur un autre jeu inventé de même taille (240 puis 77 Ko compressés).
- [x] Paroles des chants (mission 71) : lues à l’ouverture d’un chant ou des paroles d’un plan. Avec 308 chants inventés, 526 Ko de moins au démarrage. Un membre n’en recevait déjà pas.
- [x] Démarrage d’un membre (mission 75) : 40 Ko compressés avec 300 fiches et deux ans d’usage. Retirer tout le passé restant ne gagnerait que 14 à 18 %. Ne pas découper davantage sans nouvelle mesure.

## Lot 1 : avant d'entrer de vrais membres

### 1.3 Donner des droits par responsabilité (sensible)

**Mission 53.** [Guide des rôles et permissions](roles-et-permissions.md). Les super-administrateurs créent des rôles et les cumulent sur les comptes membres depuis Réglages. Six modèles sont fournis, sans attribution automatique.

- [x] Configurer les responsabilités parmi dix domaines, puis afficher les droits cumulés avant validation.
- [x] Limiter les données, écrans et opérations aux domaines autorisés. Contrôler les droits côté API et tester la révocation.
- [x] Attendre l’accord de l’API avant de retirer un plan, un événement ou une équipe. Dire à l’écran qui lit les réponses, préférences et parcours.
- [ ] En équipe, choisir les responsables réels et vérifier les accès aux notes et aux réponses de formulaires avant toute attribution.

### 1.5 Essayer la mise en ligne (sensible)

Déjà essayé en local, sauvegarde et restauration comprises : [mise-en-ligne.md](mise-en-ligne.md).

- [ ] Vrai serveur de test, avec les données de démonstration.
- [x] Scripts de sauvegarde automatique et d’essai de restauration, essayés en local.
- [x] Mise à jour de `88ee698` vers l’ensemble des propositions ouvertes, essayée en local avec Docker (mission 63).
- [ ] Sauvegarde automatique programmée, puis restaurée avec succès sur ce serveur.
- [ ] Copie des sauvegardes hors du serveur, et alerte en cas d’échec.
- [ ] Coût mensuel noté.

### Tests sur une vraie base (mission 66)

- [x] La CI lance les tests qui ont besoin de PostgreSQL, la mise à jour d'une base remplie d'anciennes données et les parcours essentiels. Un seul test ignoré la fait échouer.
- [x] Premier passage sur GitHub réussi le 24/12/2026, en 1 min 20.
- [ ] Rendre ce contrôle obligatoire avant d'accepter une proposition (réglage du dépôt).
- [x] Avant 2030 : des tests utilisaient 2030 et 2031 comme « futur » et auraient fini par échouer. Une date qui doit rester à venir s'écrit avec `YEAR` (`apps/api/src/__tests__/future.ts`).

### Passe de sécurité (mission 64)

- [x] Les 151 routes de l’API appelées avec chaque type de compte et chaque droit seul : aucun accès de trop. Le contrôle est maintenant un test permanent.
- [x] Lien d’invitation : une seule utilisation, même ouvert plusieurs fois au même instant.
- [x] Une connexion en direct est coupée après un changement de mot de passe, de rôle ou un retrait d’accès, au prochain changement fait dans l’application.
- [x] Requêtes mal formées : refusées au lieu de provoquer une panne. Les données refusées ne sont plus écrites dans la sortie du serveur.
- [ ] Non vérifié : derrière Caddy, et avec plusieurs instances de l’API.
- [x] Seconde passe sur l’ensemble réuni (mission 80) : aucune fuite ni élévation de droits trouvée. Deux défauts corrigés : un import aux très nombreux éléments pouvait bloquer l’API une dizaine de secondes, et une page de demandes terminées mal demandée donnait une erreur 500.
- [ ] À suivre : une alerte de sécurité sur `mysql2`, amené par l’outil Prisma. L’application utilise PostgreSQL et ne semble pas concernée ; le correctif proposé demande Prisma 8.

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

- [x] **Mission 52.** [Étude de faisabilité et risques](playlist-propresenter.md). L’API officielle permet de créer une playlist de présentations existantes. L’import des paroles et la vérification des diapositives restent à faire dans ProPresenter.

Le protocole d’essai proposé utilise une copie de la bibliothèque. La compatibilité avec la version de l’équipe reste à vérifier. Aucune connexion à ProPresenter n’a été ajoutée à Rassemble.

## Plusieurs personnes en même temps

- [x] Un pointage ou un message ne fait recharger que les comptes concernés, et les rechargements sont répartis dans le temps.
- [x] Connexion : toute la salle peut se connecter derrière une même adresse IP. Dix essais par minute sur un même compte.
- [x] Une modification croisée est refusée au lieu d’être écrasée : tâches, salles, groupes, liens, foyers, informations de l’église, annonces, événements, cultes et leur déroulé, rencontres, comptages, listes et parcours.
- [x] Supprimer un chant ou un arrangement ne bloque plus les cultes qui le jouent.
- [x] Au démarrage, l’application ne reçoit que les données récentes ; le reste est lu à la demande.
- [x] Préférences d’un bénévole, titre, introduction et date limite d’un formulaire : même règle. L’écrasement a été constaté, puis corrigé.
- [x] Équipes, types de culte et places ouvertes : même règle. Supprimer une équipe ou un type annonce d’abord ce qui serait effacé avec.
- [x] Accepter ou refuser une annonce porte sur ce que le responsable a lu. Si elle a changé depuis, ou si quelqu’un d’autre a déjà décidé, rien n’est enregistré et l’écran montre la nouvelle version. Les demandes d’événement et de groupe ne sont pas concernées : elles ne se modifient pas.
- [ ] Non vérifié : un dimanche réel, avec beaucoup de téléphones sur le même réseau.
- [x] Une page lue pendant que quelqu’un supprime ce qu’elle affiche ne donne plus d’erreur (mission 74).
- [x] Appuyer de nouveau après une réponse perdue : l’action n’est faite qu’une fois, et l’écran ne dit plus « rien n’a été enregistré » à tort (mission 77).
- [x] Dimanche matin simulé avec 300 téléphones : aucune donnée fausse, perdue ou en double ; un petit serveur ne s’engorge plus et ne refuse plus à tort (mission 76).
- [x] Un téléphone attend la fin d’un chargement avant d’en demander un autre, réessaie seul quand le serveur est trop occupé et ne manque plus un changement survenu pendant son démarrage (mission 78).

## Agenda : deux demandes du groupe (2 janvier 2027)

### Événements sur plusieurs jours

- [x] Agenda → « Nouvel événement » → « Sur plusieurs jours de suite » : un événement par jour, reliés par un identifiant commun. Tout est créé, ou rien si une salle est prise un des jours.
- [x] Portail : une seule carte, une case par jour. Plusieurs jours s'envoient en une fois ; chacun a ses places et sa liste d'attente.
- [x] Modifier ou supprimer : ce jour seulement, ou aussi les autres jours à venir. Les jours passés gardent ce qui a eu lieu.
- [ ] À essayer avec les prochains « 10 jours de prière ».
- [ ] Ensuite, si le groupe en a besoin : ajouter un jour à une série déjà créée, des jours qui ne se suivent pas, et réunir en une série des événements déjà créés ou importés.

### Import de plusieurs événements

- [x] Agenda → « Importer », avec le droit « Événements » : modèle CSV, aperçu ligne par ligne, puis création tout ou rien. Titre, date et heure de début obligatoires ; heure de fin ou durée, lieu, catégorie et description facultatifs. 1 000 lignes au plus.
- [x] Un événement déjà présent (même titre, même début) est ignoré, sauf accord. Un envoi répété ne crée rien en double.
- [ ] À essayer avec un vrai programme du groupe.
- [ ] Ensuite, si le groupe en a besoin : réserver les salles depuis le fichier (aujourd'hui le lieu reste un texte), et lire les fichiers .ics de Google Agenda ou d'Apple Calendrier, dont les répétitions et les journées entières demandent plus de travail.

Une synchronisation dans les deux sens avec Google ou Apple n'est pas conseillée : elle demande de garder les accès aux comptes personnels.

### Répartition des inscrits (bus, chambres, tables)

- [x] Page des inscrits d'un événement → « Répartitions » : 5 au plus, 60 emplacements au plus chacune, nombre de places facultatif. Placement à la main ou automatique, foyers gardés ensemble quand ils tiennent.
- [x] « Montrer aux inscrits » (éteint au départ) : chacun voit seulement son emplacement dans le portail. Export CSV : une colonne par répartition.
- [ ] À essayer pour une vraie sortie.
- [ ] Ensuite, si le groupe en a besoin : imprimer une liste par emplacement, copier une répartition d'un jour à l'autre, séparer les personnes d'une même inscription.

## Propositions en discussion

Les équipes peuvent déjà essayer les circuits avant de décider lesquels ouvrir.

### Mission 54 — Demandes aux départements

[Guide de configuration et essai en équipe](demandes-departements.md). Les réglages permettent de créer ou renommer les départements et de combiner leurs interventions. Les 23 départements et les 24 circuits proposés sont facultatifs, désactivés et sans attribution. Une nouvelle migration crée les tables de configuration, des demandes et de leurs volets.

- [x] Vérifier avec des comptes fictifs une demande commune, les réponses séparées, l’ordre des accords et l’absence de réservation ou de publication automatique.
- [x] Vérifier sur PostgreSQL les envois répétés, deux décisions concurrentes et le changement de destinataire sans transfert des échanges passés.
- [x] Dans Annonces, préparer une semaine par jour et support en séparant les textes validés de ceux à relire.
- [x] Relecture (mission 79) : plus de demande en double après une coupure, avertissement avant de laisser un volet sans destinataire, 20 demandes en cours au plus, demandes terminées lues à la demande, réglages modifiables à plusieurs, réponses qui suivent leur question.
- [ ] En équipe, valider les intitulés, les destinataires, les circuits et la conservation des données avant ouverture. Conserver les circuits sensibles en brouillon en attendant cette décision.
- [ ] Choisir le canal de rappel et les appareils à essayer. Aucun envoi de notification mobile n’a été ajouté.

## Décisions pour le groupe

Restent à trancher en groupe :

- Données : qui répond à une demande de suppression ? Combien de temps garder le journal, les messages privés et les sauvegardes ?
- Sauvegardes : qui garde la copie hors du serveur, et qui lit le journal des sauvegardes chaque semaine ?
- Droits : la licence de chants couvre-t-elle le stockage des paroles pour l'équipe ?

### Tranché le 30 décembre 2026

Choix faits par une personne de l'équipe, à signaler au groupe.

Fait :

- [x] Jour de culte : réglable pour chaque type de culte (samedi, dimanche ou autre). Une nouvelle installation propose le samedi.
- [x] Listes déroulantes : statuts des fiches, catégories d'événements et types de groupes se modifient dans les Réglages. Statut « Sympathisant » ajouté. L'ordre des types de culte se règle dans « Équipes et types ».
- [x] Champ personnalisé à plusieurs choix (« Langues parlées »), à côté du champ à un seul choix.
- [x] Statut des autres : un simple membre ne le reçoit plus. Les responsables du planning, des équipes, des événements et des présences le gardent, pour ne pas proposer une personne inactive.
- [x] Genre : facultatif. Un visiteur créé au pointage n'en a pas.
- [x] Lien d'invitation déjà utilisé : la page propose de se connecter avec le mot de passe choisi.
- [x] Connexions : 400 par minute et par adresse IP, toujours 10 par compte.
- [x] Chants : la répétition d'une section (« x2 ») est gardée.
- [x] Dons : un droit à part, donné compte par compte dans les Réglages. Les administrateurs ne l'ont pas d'office : après la mise à jour, l'un d'eux doit le donner aux bonnes personnes.
- [x] Import des foyers : l'aperçu montre les foyers du même nom et leurs membres ; il faut choisir d'en rejoindre un ou d'en créer un autre. L'export contient aussi les foyers.
- [x] Conservation : une fiche sans activité depuis 3 ans est signalée aux super-administrateurs (Accueil et Personnes), qui la gardent ou la suppriment. Rien n'est effacé tout seul. Le compte part de la création de la fiche ; pour les fiches déjà là, de la mise à jour, car leur date de création n'est pas connue.
- [x] Heures du sabbat : coucher du soleil du vendredi et du samedi, sur l'accueil, l'agenda et l'accueil du portail, quand le culte principal est le samedi. Calculées sans service extérieur, pour la ville de l'église ou la plus proche, choisie dans les Réglages.
- [x] « Célébration » s'appelle « Culte ». Chaque samedi part de la trame de l'église (école du sabbat puis culte), avec les besoins techniques et les vidéos à projeter.
- [x] Comptes : chacun peut demander le sien, un super-administrateur valide. Une demande sans réponse après 90 jours est signalée, jamais effacée toute seule.

À faire :

- [ ] Trame du sabbat : la mettre sur le site existant (Cultes → « Équipes et types » → « Mettre la trame du sabbat »).
- [ ] Demandes de compte : les activer sur le site (Réglages → « Demandes de compte ») quand l'équipe est prête à y répondre.
- [ ] Rappels par e-mail : service d'envoi à choisir. Les règles (qui, quand, une seule fois) sont dans `apps/api/src/reminders` ; il reste le choix de chaque personne et l'envoi.
- [ ] Rappels par notification : créer la clé sur le serveur ([mode d'emploi](mise-en-ligne.md#notifications--services-et-annonces)), puis essayer sur un vrai iPhone et un vrai Android.

Gardé tel quel : un compte est nécessaire pour proposer une annonce ; matin avant 12 h et soir à partir de 18 h ; code postal en champ personnalisé ; 20 demandes en cours par personne ; nom de la personne qui répond visible des autres destinataires ; nombre de demandes, sans leur contenu, dans l'export d'une fiche.

### Idées

- Verset du jour sur la page de connexion, dans une traduction libre de droits. Pas prioritaire.
