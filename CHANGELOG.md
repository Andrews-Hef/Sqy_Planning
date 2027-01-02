# Journal des versions

Les changements notables de Rassemble, version par version. Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/), numérotation [SemVer](https://semver.org/lang/fr/).

## [Non publié]

### Ajouté

- **Messages privés** (Portail → Messages) : deux adultes s'écrivent, s'ils ont un groupe en commun ou si la personne figure dans l'annuaire. Texte seul. Chacun peut bloquer l'autre, supprimer ses messages et activer une notification, sans nom ni texte. Les administrateurs ne peuvent pas lire ces messages dans l'application, sauf ceux qu'une personne leur signale (Réglages → « Messages signalés »). [Qui lit quoi](docs/roles-et-permissions.md#messages-privés--qui-lit-quoi). Rien n'est effacé tout seul : durée de conservation à décider. Migration : `20270103110000_messages_prives`.
- **Répartir les inscrits** par bus, chambre ou table, depuis la page des inscrits d'un événement : à la main, ou « Répartir automatiquement » sans dépasser les places, les foyers ensemble quand ils tiennent. « Montrer aux inscrits » (éteint au départ) fait voir à chacun son seul emplacement. L'export CSV gagne une colonne par répartition. Migration : `20270103100000_repartition_inscrits`.
- **Suivre le culte en direct** : le jour du culte, « Suivre en direct » montre en grand le moment en cours, son responsable, le temps écoulé, le suivant et l’avance ou le retard. Qui peut modifier le culte fait avancer ; les bénévoles suivent sur leur téléphone. Migration : `20270102170000_deroule_en_direct`.
- **Demander un compte** depuis la page de connexion. Un super-administrateur accepte (nouvelle fiche « Visiteur », ou fiche existante sans compte) ou refuse ; avant cela, la personne ne peut pas se connecter. **Désactivé au départ** : Réglages → « Demandes de compte ». L'application n'envoie pas d'e-mail : prévenir la personne soi-même.
- **Trame du sabbat** : école du sabbat à 9 h 30, puis culte à 11 h, avec durées, postures (assis, debout, à genoux) et rôles. Chaque nouveau culte en part, déjà rempli. Une nouvelle installation l'a d'office. **Sur une installation existante** : Cultes → « Équipes et types » → modifier le type « Culte » → « Mettre la trame du sabbat », puis enregistrer. Les cultes déjà préparés ne changent pas.
- **Qui fait quoi** : le nom du prédicateur, des chantres, des officiants… se saisit une fois et se met sur toutes les lignes du rôle. Un invité ou plusieurs personnes s'écrivent librement.
- **Technique et projection** : pour chaque moment du culte, micros et matériel, commentaire pour la technique, vidéos et images à projeter (un lien, ou la description du fichier apporté). « Fiche technique » les réunit, à lire ou à copier.
- **Mes moments à préparer** (Portail, Mon agenda) : la personne à qui un moment est confié remplit elle-même son contenu et ses besoins, jusqu'au début du culte. Les bénévoles y lisent aussi le déroulé complet.
- **Jour habituel** de chaque type de culte : un nouveau plan propose le prochain samedi, dimanche ou autre jour choisi. Une nouvelle installation commence le samedi.
- **Heures du sabbat** sur l'accueil et dans l'agenda, quand le culte principal est le samedi. Si la ville de l'église n'est pas reconnue, choisir la plus proche dans les Réglages.
- **Rappels aux bénévoles** par notification : 2 jours avant un service, et 5 jours avant sans réponse. Chacun les active sur son appareil (Portail, Mon agenda). Rien ne part tant que `PUSH_PRIVATE_KEY` et `PUSH_CONTACT` ne sont pas remplis sur le serveur.
- **Notes de suivi pastoral** datées, sur la fiche et dans Personnes → Suivi pastoral. Le droit se donne compte par compte dans les Réglages ; personne ne l'a au départ. Chacun peut demander les notes qui parlent de soi, mais ne les lit pas dans l'application.
- **Notification pour une nouvelle annonce**, au choix de chacun (Portail, Mon agenda). Les rappels de service déjà activés continuent ; les annonces sont à cocher. Ce qui est déjà publié n'est pas signalé.
- **Annuaire des membres** dans le portail. Personne n'y figure au départ : chacun choisit d'y être et ce qu'il montre (téléphone, e-mail, ville, jour d'anniversaire). Ni les mineurs ni les fiches inactives n'y apparaissent.
- **Sortie des enfants** (Agenda → Check-in) : un code est remis au parent à l'arrivée, le même pour une fratrie, et demandé à la sortie. Sans le code, le nom de la personne est gardé.
- **Fichiers** des chants et des groupes : partitions en PDF et enregistrements MP3 ou M4A, à écouter ou à télécharger. Ils sont gardés dans la base, donc dans les sauvegardes, qui grossissent d'autant (1 Go de fichiers au plus en tout).
- **Automatisations** (Tâches → Automatisations) : une tâche se crée toute seule quand un visiteur est ajouté, quand quelqu'un devient membre ou répond à un formulaire. Un import n'en crée aucune.
- **Listes déroulantes** (Réglages) : ajouter, renommer, colorer, ranger ou retirer les statuts des fiches, les catégories d'événements et les types de groupes. Réservé aux super-administrateurs. Retirer un choix utilisé demande par quoi le remplacer. Quelques choix dont l'application a besoin (« Membre », « Culte »…) se renomment mais ne se retirent pas.
- **Statut « Sympathisant »**, après « Participant régulier ».
- **Champs personnalisés à plusieurs choix** (Réglages) : par exemple les langues parlées. Les choix se cochent sur la fiche, servent de critère dans les listes et passent par l'import et l'export CSV, séparés par des virgules. Le type d'un champ ne change pas : pour remplacer un champ à un seul choix, en créer un nouveau. Migration : `20270102130000_champs_a_plusieurs_choix`.
- **Ordre des types de culte** (Cultes → « Équipes et types ») : « Nouveau plan » propose le premier de la liste.
- **Répétition** d'une section de chant (« x2 »), gardée à l'import et à l'export.
- **Import depuis Excel** (Personnes → Importer, Agenda → Importer) : un fichier .xlsx se choisit directement, sans passer par le CSV. La première feuille visible est lue ; s'il y en a d'autres, l'aperçu le dit. Les anciens fichiers .xls et ceux protégés par un mot de passe sont à enregistrer de nouveau en .xlsx.
- **Import d'événements** (Agenda → Importer) : tout un programme depuis un fichier Excel ou CSV, avec un modèle, un aperçu et les doublons signalés. Il ne réserve aucune salle et n'ouvre aucune inscription.
- **Événements sur plusieurs jours** (Agenda → Nouvel événement → « Sur plusieurs jours de suite ») : un événement par jour, de 2 à 60 jours, chacun avec ses places, sa liste d'attente, sa salle et ses présences. Dans le portail, une seule carte : chacun coche les jours où il vient. Modifier ou supprimer porte sur un jour, ou aussi sur les autres jours à venir ; les jours passés ne changent pas. Migration : `20270102150000_evenements_plusieurs_jours`.
- **Clés d'accès pour d'autres outils** (Réglages) : le site de l'église ou un écran d'accueil peut lire les événements à venir, les cultes à venir et les annonces du site. Lecture seule, sans rien de l'annuaire. La clé ne s'affiche qu'une fois et se retire tout de suite. Réservé aux super-administrateurs ; aucune clé n'existe au départ. [Exemple d'appel](docs/roles-et-permissions.md#connecter-un-autre-outil). Migration : `20270102160000_cles_acces`.
- **Annoncer un événement** (Agenda, ouvrir l'événement) : le formulaire est déjà rempli. La date, l'heure et le lieu suivent l'événement s'il change, et **supprimer l'événement supprime son annonce**.
- **Sujets de prière** : un type d'annonce à part. « Reprendre » publie la suivante à partir de la précédente, par exemple chaque semaine avec d'autres noms.
- **Responsabilités depuis la fiche** (Accès à l'application) : « Membre », « Membre avec des responsabilités » (rôles à cocher, avec leurs droits) ou « Super-administrateur », dès l'invitation ou plus tard. Les attributions des Réglages restent.
- **Voir comme** (fiche d'une personne → Accès à l'application) : un super-administrateur voit l'application comme cette personne, pour comprendre un problème. Lecture seule, 30 minutes au plus, noté dans le journal. Ses dons, le suivi pastoral, ses demandes aux départements et ses données personnelles restent masqués.
- **Dons** : un don saisi par erreur peut être corrigé ou supprimé, par les seuls comptes qui ont le droit « Dons ». Le journal en garde la trace.

### Corrigé

- « Je m'inscris » ne faisait rien après s'être retiré du même service.
- Supprimer une fiche, un événement, un culte ou un groupe annonce maintenant tout ce qui disparaît avec : accès, inscriptions, affectations, fichiers, et nom du donateur.
- Une fiche supprimée par quelqu'un d'autre ne fait plus disparaître le formulaire en cours de saisie.
- Un don de « -5 » devenait 5 €, et « 0 place » devenait 1 : la saisie est maintenant refusée.
- Une date de naissance future, un téléphone sans chiffre et une tonalité inconnue sont refusés. L'import signale un téléphone incomplet.
- La recherche trouve un numéro de téléphone quelle que soit son écriture.
- Un poste retiré d'une équipe ne compte plus « à pourvoir » quand il n'y reste que des refus.
- Un événement qui finit après minuit indique « (le lendemain) ».
- Affichage : formulaire d'indisponibilité qui dépassait de son cadre, longs liens dans les discussions, responsable d'un élément du déroulé absent sur téléphone, titres d'onglet du portail.

### Modifié

- **« Célébration » devient « Culte »** partout dans l'application. Le type et les cultes nommés exactement « Célébration » sont renommés ; un autre nom est gardé.
- Choisir un chant garde le nom du moment (« Chant de repentance ») et affiche le titre du chant dessous.
- **Portail : deux onglets au lieu de trois.** « Mon agenda » réunit mes services, mes inscriptions et les rencontres de groupe où j'ai dit venir. « Actualités » réunit annonces et événements, avec les choix Tout, Événements, Infos et Prière. Les anciennes adresses mènent aux nouvelles pages.
- **Actualités** : un événement annoncé n'apparaît qu'une fois. Les prochains cultes sont indiqués à part, sans inscription. Un seul bouton « Proposer » sert aux événements, aux informations et aux sujets de prière. « Nouveau » ou « Modifiée le… » s'affiche pendant une semaine. **Une annonce acceptée pour le portail est maintenant visible avant son premier jour de diffusion.**
- **Accueil des membres** : les actualités et le prochain rendez-vous, en haut de la page.
- Les fiches sans activité depuis 3 ans sont signalées aux super-administrateurs, qui les gardent ou les suppriment. Rien n'est effacé tout seul. Pour les fiches déjà là, les 3 ans partent de cette mise à jour.
- Import et export des foyers. Si un foyer porte déjà le même nom, l'aperçu montre ses membres et demande de le rejoindre ou d'en créer un autre.
- **Dons : un droit à part.** Il se donne compte par compte dans les Réglages. **Après la mise à jour, plus personne ne voit les dons** tant qu'un super-administrateur n'a pas donné ce droit.
- Le champ « Notes » d'une fiche s'appelle « Remarques », aussi dans l'import et l'export. Un fichier avec une colonne « Notes » est toujours reconnu.
- Nouveau style : une couleur par rubrique. (#60, #62)
- Le genre d'une fiche est facultatif.
- Un simple membre ne reçoit plus le statut des autres.
- 400 connexions par minute et par adresse IP au lieu de 100 ; toujours 10 par compte.

Migrations : `20261230120000_jour_habituel_et_genre_facultatif`, `20261230130000_droit_dons`, `20261230140000_fiches_sans_activite`, `20261230150000_rappels`, `20261230160000_ville_du_soleil`, `20261230170000_annonce_modifiee`, `20270101090000_suivi_pastoral`, `20270101100000_notifications_annonces`, `20270101110000_annuaire`, `20270101120000_automatisations`, `20270101130000_fichiers`, `20270101140000_sortie_enfants`, `20270102100000_trame_du_culte`, `20270102110000_annonces_liees`, `20270102120000_listes_modifiables`.

## [0.3.1] - 2026-12-30

Première version publiée de la série 0.3 : le tag `v0.3.0` n'a produit ni images ni release, car le scan de sécurité a bloqué la publication. Lire aussi « À savoir avant de mettre à jour » de la 0.3.0 ci-dessous.

### Sécurité

- `mysql2` forcé en version 3.25 ou plus (CVE-2026-139877, injection SQL). Ce paquet n'est utilisé que par la CLI Prisma : l'application n'utilise pas MySQL. (#76)

### Modifié

- **Image Docker de l'API allégée** : les dépendances passent d'environ 430 à 190 Mo. Sont retirés TypeScript, l'interface de Prisma Studio, les outils `prisma dev` (dont PGlite) et les moteurs des autres bases que PostgreSQL. La CI lance désormais l'image sur un vrai PostgreSQL (migrations puis démarrage). (#76)

### CI

- Les artifacts `.dockerbuild` du workflow Release sont conservés 3 jours au lieu de 90. (#76)

## [0.3.0] - 2026-12-30 (non publiée)

### À savoir avant de mettre à jour

- **25 nouvelles migrations** de base : elles s'appliquent seules au démarrage de l'API (`prisma migrate deploy`). Faire une sauvegarde avant.
- **Nouvelle variable** `APP_TIME_ZONE` (par défaut `Europe/Paris`) : fuseau de l'église pour les dates limites, annonces du jour, retards, etc.
- **Les deux secrets JWT doivent être différents** : l'API refuse de démarrer si `JWT_ACCESS_SECRET` et `JWT_REFRESH_SECRET` sont identiques.
- **Licence** : le projet est désormais sous [AGPL-3.0](LICENSE).

### Ajouté

- **Rôles délégués** (mission 53) : des responsabilités par domaine (célébrations, chants, annonces, présences, événements, statistiques, formulaires, parcours…) confiées à des membres depuis les Réglages, cumulables. Guide : [docs/roles-et-permissions.md](docs/roles-et-permissions.md). (#29, #31)
- **Demandes aux départements** (mission 54) : portail de demandes, circuits de validation réglables, historique par volet. (#28, #43, #57)
- **Annonces** : proposées depuis le portail, relues par un admin (accepter, corriger, refuser avec un motif), affichées entre deux dates ; texte prêt pour la projection au culte. (#10, #20, #42)
- **Personnes** : import et export CSV (aperçu, doublons, tout ou rien, fichiers de tableur réels), fusion de fiches en double, foyers, champs personnalisés, listes enregistrées par critères, statistiques de la communauté, données personnelles en JSON. (#8, #13, #15, #16, #51)
- **Groupes** : rencontres avec réponses, accès libre / sur demande / confidentiel, liens utiles. (#12, #14)
- **Célébrations** : vue « Grille », abonnement iCalendar personnel, postes ouverts à l'inscription, préférences des bénévoles (dont moments de la journée) et proposition automatique d'affectations. (#12, #13, #15, #33, #47)
- **Chants** : paroles en sections, arrangements et transposition des accords, import de fichiers .txt, paroles d'un plan en .zip, liens, rapport d'utilisation. (#9, #14, #51)
- **Agenda** : événements proposés par les membres, comptage des présents sans noms. (#13, #14)
- **Formulaires** et **parcours de suivi**, **tâches des admins**. (#15, #17)
- **Journal des modifications** (Réglages, admin) : une ligne par écriture, sans contenu. (#13)
- **Page publique** `/bienvenue`, désactivée par défaut. (#12)
- **Dons** : bouton vers un lien SumUp réglé dans les Réglages (aucun paiement dans l'application). (#7)
- **Déploiement** : sauvegarde automatique de la base et essai de restauration (`deploy/*.sh`), guide de mise en ligne. (#12, #30, #32)

### Modifié

- **Démarrage beaucoup plus léger** : `/api/bootstrap` n'envoie que les données récentes ; historiques, inscrits, discussions, tâches terminées et paroles sont chargés à la demande. (#18, #21, #22, #25, #26, #39, #48, #50)
- **Temps réel** : seuls les comptes concernés sont prévenus, un rechargement à la fois, reprise automatique après une coupure. (#35, #56)
- **Connexion** : limites de débit adaptées à toute une salle derrière la même adresse IP. (#36)
- **Tenue en charge** : un dimanche matin avec 300 téléphones connectés. (#55)

### Corrigé

- Plus d'écrasement silencieux de la modification d'un autre administrateur (fiches, équipes, types, formulaires, préférences…) : un conflit est signalé. (#37, #40, #42, #44)
- Un bouton pressé de nouveau après une réponse perdue ne refait pas l'action ; aucun doublon d'import après une coupure. (#49, #54)
- Saisies gardées en cas de refus, petits écrans, boutons nommés pour les lecteurs d'écran. (#34, #52)
- Lectures sûres pendant une suppression, blocages et dates limites. (#53)
- Services refusés exclus de l'historique. (#19)
- Un membre ne reçoit plus ses propres notes de suivi. (#11)

### Sécurité

- Deux passes de sécurité : droits vérifiés sur toutes les routes, données réservées absentes de ce que reçoit un membre. (#45, #58)

### Tests et CI

- Tests en vraie base PostgreSQL lancés dans la CI, scénarios sans données de démonstration, imports en volume. (#23, #46, #49)

## [0.2.0] - 2026-12-20

- Réglages : informations de l'église, gestion des administrateurs.
- Célébrations : types et équipes configurables, modèles de déroulé, bibliothèque de chants, indisponibilités des bénévoles.
- Salles et matériel, inscriptions aux événements avec liste d'attente. (#5)

## [0.1.0] - 2026-12-19

- Première version : Accueil, Personnes, Célébrations, Groupes, Agenda & présences, Dons, Portail membre, API NestJS + PostgreSQL, authentification, temps réel, déploiement Docker.

[0.3.1]: https://github.com/Andrews-Hef/Sqy_Planning/compare/v0.2.0...v0.3.1
[0.3.0]: https://github.com/Andrews-Hef/Sqy_Planning/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/Andrews-Hef/Sqy_Planning/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Andrews-Hef/Sqy_Planning/releases/tag/v0.1.0
