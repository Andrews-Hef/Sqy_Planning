# CLAUDE.md

Guide pour les agents (Claude Code) qui travaillent sur ce dépôt.

## Le projet

**Rassemble** : plateforme modulaire de gestion de communauté (église / association), inspirée de Planning Center et de son app membre Church Center. Interface **en français**.

On s'inspire du style seulement. Ne jamais reprendre le nom, le logo, les textes ou les images de Planning Center.

Modules : Accueil, Personnes (`people`), Cultes (`services`), Groupes (`groups`), Agenda & présences (`calendar`), Dons (`giving`), plus un Portail membre (`/portal`).

## Priorités du groupe

- `docs/priorites.md` : ce que le groupe veut, dans quel ordre, et l'état de chaque fonction. Le lire avant de développer une fonction, et le mettre à jour dans la même PR.
- `docs/prochaines-taches.md` : tâches prêtes à prendre, avec leurs critères de fin.
- `CONTRIBUTING.md` : guide pour les membres du groupe qui codent avec une IA.
- Pas de paiement dans l'application : les dons passent par un lien SumUp. Ne pas étendre le module Dons (corriger ou supprimer un don saisi suffit).
- Le dépôt est public : aucune vraie donnée de membre, aucune parole de chant protégée.

## Workflow git (obligatoire)

- **`main` est protégée** : jamais de commit direct ni de force push. On y arrive seulement par une pull request `dev` → `main`, ouverte quand l'utilisateur le demande (pour une livraison).
- **Claude (et le propriétaire du dépôt) travaillent sur `dev`** : commiter et pousser sur `dev`, sans ouvrir de PR à chaque changement.
  ```sh
  git switch dev && git pull
  # … modifications …
  git commit -m "feat(giving): …" && git push
  ```
- **Autres contributeurs** : créer une branche depuis `dev` (`feat/…`, `fix/…`, `chore/…`, `docs/…`) et ouvrir une PR vers `dev`.
- Messages de commit au format Conventional Commits : `feat(groups): liste des groupes`, `fix(people): …`.
- Avant de pousser : `npm run lint`, `npm test` et `npm run build` doivent passer (la CI les relance, et construit aussi les images Docker).
- **Pas d'attribution à Claude** : ne pas ajouter de ligne `Co-Authored-By: Claude …` dans les commits, ni de mention « Generated with Claude Code » dans les PR.

## Commandes

Monorepo npm (workspaces) : `apps/web` (@rassemble/web), `apps/api` (@rassemble/api), `packages/shared` (@rassemble/shared).

```sh
npm install
npm run db:up                              # PostgreSQL de dev (docker-compose.dev.yml)
npm run dev:api                            # API NestJS (watch), http://localhost:3000/api
npm run dev:web                            # front Vite, proxy /api et /socket.io vers l'API
npm run prisma:migrate -w @rassemble/api   # nouvelle migration après un changement de schéma
npm run seed -w @rassemble/api             # remet les données de démo (mot de passe : rassemble)
npm run lint                               # oxlint (web) + tsc (api)
npm test                                   # vitest (web et api)
# Tests en vraie base, mise à jour d'anciennes données et parcours (lancés par la CI ; le nom de la base doit contenir « test ») :
TEST_DATABASE_URL=… npm run test:base
npm run build                              # build de tous les workspaces
```

Comptes de démo : `julien.roux@exemple.fr` (admin), `sophie.martin@exemple.fr` (membre).

## Stack

- **Front** : Vite 8, React 19, TypeScript (strict, `verbatimModuleSyntax` : utiliser `import type`, et pas d'`enum` à cause de `erasableSyntaxOnly`), Tailwind CSS v4 (thème dans `apps/web/src/index.css`, pas de `tailwind.config`), Zustand, React Router 7, Lucide React, police Figtree, socket.io-client.
- **API** : NestJS 12, Prisma 7 (générateur `prisma-client`, sortie `src/generated/prisma`, adaptateur `@prisma/adapter-pg`), PostgreSQL 17, JWT (accès + rafraîchissement), argon2, class-validator, Socket.IO. TypeScript 5.9 (décorateurs).
- **shared** : uniquement des types (`import type`), aucun code exécuté : l'API ne peut pas charger de TypeScript depuis `node_modules`.

## Architecture

```
apps/web/src/
  app/modules.ts        # registre des modules : libellé, route, icône, couleur d'accent, ready
  auth/                 # LoginPage, DataGate (chargement, temps réel, toast d'erreur)
  components/layout/    # AppLayout (barre du haut + Outlet), Sidebar
  components/ui/        # Button, Card, Badge, Avatar, Modal, Field, PageHeader…
  components/charts/    # ColumnChart, BarList et leur tableau pour lecteur d'écran (Dons, Statistiques)
  lib/api.ts            # client REST typé (token, rafraîchissement sur 401, x-socket-id)
  lib/realtime.ts       # Socket.IO : recharge les données sur « invalidate »
  lib/format.ts         # dates fr-FR, cn() (avec tailwind-merge), normalize()…
  lib/churchTime.ts     # jours et heures de l'église, quel que soit le fuseau de l'appareil
  lib/useSave.ts        # envoi d'un formulaire : attente, refus affiché, saisie gardée
  lib/useOpenForm.ts    # formulaire qui reste affiché : suit ce que les autres enregistrent, garde la saisie
  lib/pageTitle.ts      # titre de l'onglet du navigateur
  store/useAppStore.ts  # l'unique store : données (/api/bootstrap, state.ts) + actions par domaine (people.ts, services.ts…), aides communes dans slice.ts
  store/useAuthStore.ts # session JWT (localStorage, clé rassemble-auth)
  modules/<module>/     # pages et composants propres à chaque module
  modules/settings/     # Réglages (admin) : église, page publique, champs des fiches, administrateurs, rôles délégués, journal
  portal/               # portail membre (layout séparé, sans sidebar)
apps/api/
  prisma/schema.prisma  # modèle de données ; migrations dans prisma/migrations
  prisma/seed.ts        # données de démo (prisma/demo-data.ts)
  src/auth/             # login/refresh/me, mot de passe, liens d'invitation ; guards globaux (JWT puis rôles), @Public, @Roles, @CurrentUser
  src/access-roles/     # rôles délégués aux membres ; les dix droits sont dans rules.ts
  src/accounts/         # gestion des accès (admin) : créer, rôle, lien d'invitation/réinitialisation, retirer
  src/organization/     # informations de l'église (une seule ligne, id = 1) : GET public (nom, ville), PATCH admin
  src/bootstrap/        # GET /api/bootstrap : tout ce que l'utilisateur peut voir
  src/<module>/         # people, services, groups, calendar, giving, announcements : contrôleur + service + DTO
  src/services/         # plans, setup (types de culte + modèles de déroulé, équipes), songs, arrangements, unavailabilities (un membre gère les siennes)
  src/calendar/         # événements (+ réservations et réglages d'inscription), check-ins, salles et matériel (resources), inscriptions (registrations, un membre gère les siennes) ; règles pures dans rules.ts (chevauchements, liste d'attente)
  src/event-requests/   # événements proposés par les membres, relus par un admin
  src/common/mappers.ts # lignes Prisma → types partagés
  src/common/prisma-exception.filter.ts # erreurs Prisma connues → 409 / 400 / 404 avec un message en français
  src/common/defaults.ts # types et équipes créés par create-admin (et par le seed)
  src/headcounts/       # comptage des présents, sans noms (règles et CSV dans rules.ts)
  src/journal/          # journal des modifications : intercepteur global, règles par route (routes.ts), lecture admin
  src/stats/            # statistiques (admin) : totaux seulement, règles pures dans rules.ts
  src/realtime/         # passerelle Socket.IO + intercepteur qui émet « invalidate » après chaque écriture
  src/cli/create-admin.ts
```

### Conventions

- **Une couleur par rubrique** : `app/modules.ts` la définit, `AccentZone` (ou `accentStyle(colorOf('groups'))` sur un élément) la pose dans `--accent`. Une carte qui mène à une autre rubrique prend la couleur de cette rubrique. Dans les composants, `accent-fill` pour un fond plein sous du texte blanc (dégradé), `text-(--accent)` et `bg-(--accent)/10` pour le reste ; jamais de couleur en dur. Vert vif, jaune et rouge sont réservés aux réponses. Un test vérifie que le blanc reste lisible sur chaque couleur.
- **Relief et verre** : ce qui se touche ou se lit est en relief (`Card`, `Button`, ombres `shadow-clay*`) ; ce qui reste en place pendant le défilement est en verre (`glass` : menu, barres). Pas de texte à lire sur du verre en dehors de la navigation. Le fond de page vient de `accent-page`, posé par les mises en page.
- **Toute modification de données passe par une action du store.** Une action s'ajoute dans le fichier de son domaine (`store/<domaine>.ts`, type et code) ; les écrans n'importent que `useAppStore`. Derrière un formulaire, l'action rend une promesse et le formulaire l'attend avec `useSave` : rien ne change à l'écran avant l'accord de l'API, un refus s'affiche et la saisie reste. Un simple clic (supprimer, déplacer, cocher) est optimiste, avec `sync()` : l'état change tout de suite et, en cas d'erreur, un toast s'affiche et les données sont rechargées. Exception : une suppression que l'API peut refuser selon les droits (plan, événement, équipe) attend sa réponse avec `useSave`. Les ids des créations sont générés côté client (UUID). Les composants lisent avec des sélecteurs fins : `useAppStore((s) => s.people)`.
- Écrans : un bouton répété dans une liste nomme son objet (`aria-label` qui commence par le texte visible). Texte libre dans un flex : `min-w-0` ; dans une cellule de tableau : `wrap-anywhere` ; grille : `grid-cols-1` avant `sm:grid-cols-…`. `formatLongDate` et `formatShortDate` ajoutent l'année au-delà de six mois : dans un test, fixer l'horloge.
- Jours des plans côté web : passer d'abord par `plansAround` (`planUtils.ts`) avant de comparer des jours ou des mois ; calculer le jour d'un plan est lent.
- **Erreurs** : seul un 401 au rafraîchissement déconnecte ; une API injoignable (`ConnectionError`, `lib/http.ts`) garde la session et `lib/reconnect.ts` réessaie de plus en plus rarement. Côté API, textes de validation dans `common/validation.pipe.ts` (ajouter à `FIELD_LABELS` le nom français de tout nouveau champ de DTO, un test le vérifie) et erreurs de Nest dans `common/api-exception.filter.ts`. Ne jamais journaliser une erreur Prisma brute : passer par `logSafe` (`common/log-safe.ts`), son message répète les données de la requête.
- **Mission 53, droits délégués.** Lire [le guide](docs/roles-et-permissions.md). Un compte `member` peut cumuler des responsabilités. `isAdmin` reste réservé à l’accès complet. Utiliser `can(user, permission)` pour un domaine, `@Delegate` en complément de `@Roles('admin')` sur les routes délégables. Les règles ci-dessous sur les membres ordinaires concernent les comptes sans délégation du domaine. De même, « admin » y comprend le responsable du domaine pour les fiches courantes, cultes, chants, annonces, présences et comptages, événements, statistiques, formulaires et parcours ; groupes, dons, tâches, foyers, listes, champs personnalisés, fusion, import et export des fiches, et Réglages restent à l'accès complet. Vérifier bootstrap, historiques, réponses, navigation et journal dès qu’un droit change.
- **Permissions** : tout endpoint demande un JWT (sauf `@Public`). Les dons des autres ne se lisent et ne s'enregistrent qu'avec le droit `giving` (`User.seesDonations`), donné compte par compte : ni un rôle ni un admin ne l'a d'office. Même règle pour les notes de suivi pastoral (`pastoral`, `User.seesPastoral`), jamais renvoyées à la personne dont elles parlent (`notesWhere`) ; un droit personnel de plus s'ajoute à `PERSONAL` (`auth/decorators.ts`) et à `app/useAccess.ts`. Écritures réservées aux admins (`@Roles('admin')`), sauf ce qu'un membre fait pour lui-même (répondre à ses affectations, rejoindre un groupe libre, demander à rejoindre, quitter un groupe, écrire dans ses groupes) : vérifier dans le service. Un membre donne par le lien SumUp réglé dans Réglages (`donationUrl`, https ou vide, jamais renvoyé par le `GET /organization` public) ; seul un compte qui a le droit Dons enregistre un don (`POST /donations`). Pour un membre, `/bootstrap` ne renvoie que ses propres dons.
- Niveau d'accès d'un compte à l'écran : `accessLevel` (`modules/settings/accessRoles.ts`), et rôles à cocher par `RolePicker`, sur la fiche comme dans les Réglages. Côté API, donner des rôles passe par `existingRoles`, sous `lockAccessRoles`.
- **« Voir comme »** (`auth/view-as.ts`) : un super-admin lit l'application avec les droits d'un membre, sans ses droits personnels. Le jeton n'a pas de `sub` : ni rafraîchissement, ni temps réel. Le guard refuse toute écriture et tout GET sans `@VisibleAs()`, à réserver à une lecture sans effet de bord ni donnée qu'un super-admin ne lit pas déjà ; classer chaque nouveau GET dans `VIEW_AS` (`routes-access.spec.ts`). Dans un GET visible, masquer ce qui est privé avec `user.viewedBy`. Côté web, le mode vit en mémoire (`useViewAsStore`) : lire le compte par `useCurrentUser()` ou `currentAccess()`, et afficher `<Masked />` plutôt qu'une liste vide.
- Nouvelle donnée réservée : ajouter une marque `hidden(...)` dans `membre.db.spec.ts` et la ranger dans `READS` si un droit la lit. Une route admin non classée fait échouer `routes-access.spec.ts`.
- **Comptes** : un compte (`User`) est lié à une fiche (`Person`). Pas d'envoi d'e-mail : l'admin crée un accès et reçoit un lien à usage unique (`/invitation/:token`, seul le hash SHA-256 est stocké) qu'il transmet lui-même. `tokenVersion` est incrémenté à chaque changement de mot de passe ou de rôle : le guard relit l'utilisateur à chaque requête, donc les anciennes sessions sont coupées immédiatement. Un admin ne peut ni se rétrograder, ni retirer son propre accès, ni supprimer sa propre fiche. Tout changement de mot de passe passe par `passwordColumns` (`auth/tokens.ts`) : sessions coupées et lien en attente annulé. Les routes `/api/auth/*` sont limitées en débit (`@nestjs/throttler`, `trust proxy` activé derrière Caddy) : par adresse IP, avec des limites larges car toute la salle partage la même, plus 10 connexions par minute pour un même compte depuis une même adresse (`THROTTLING`, `auth.module.ts`).
- **Champs effaçables** : un `null` est refusé (400) par `common/validation.pipe.ts`, sauf sur un champ marqué `@Clearable()` (`common/clearable.ts`) ; `null-fields.spec.ts` en garde la liste. Dans le store, un patch passe par `nullify()` : JSON supprime `undefined`, donc un champ vidé ne serait pas enregistré.
- Tailles et dates reçues : la durée de la validation croît avec le carré du nombre d'éléments. Une route qui accepte plus de 100 Ko passe par `acceptImports` (`apps/api/src/common/import-body.ts`), qui borne à 1 000 éléments par liste ou objet et 50 000 en tout. Une date donnée telle quelle à Prisma doit être complète (`@Matches` en plus de `@IsDateString`), sinon erreur 500.
- Le temps réel ne transporte **aucune donnée** : seulement « invalidate », puis le client recharge `/api/bootstrap` et l'historique des pages ouvertes. L'écran qui écrit n'est pas prévenu : si une écriture arrive pendant un rechargement, `load()` relit.
- Temps réel, reprises : un seul rechargement à la fois (`followChanges`) ; ce qui change pendant un chargement est lu par un seul autre ensuite. À la première connexion, l'écran ne recharge pas : l'API envoie « invalidate » seulement si un changement concerne ce compte depuis sa lecture de `/bootstrap` (`reading`, `handleConnection`, `realtime.gateway.ts`, en mémoire, une minute, une seule instance d'API). Un 503 (`isBusy`, `useConnectionStore.busy`) est réessayé seul : `lib/reconnect.ts` au premier chargement, `lib/realtime.ts` ensuite. Une lecture sans réponse après une minute compte comme une coupure (`readLimit`), jamais une écriture. `sync()` sans résultat à reprendre relit les données si un chargement est parti pendant l'envoi.
- Temps réel, qui est prévenu : tout le monde, sauf si la route porte `@Concerns` (`apps/api/src/realtime/audience.ts`), à réserver aux données que personne d'autre ne lit. Changer qui lit les présences ou les messages oblige à changer cette règle ; `audience.db.spec.ts` compare les deux. Quand la réponse ne doit pas nommer les comptes à prévenir, `@Concerns(namedAudience)` avec `concerning(résultat, comptes)` ; un oubli prévient tout le monde. Une connexion suit la même règle que l'API (`ver` = `tokenVersion`) : une session périmée est coupée à l'envoi suivant.
- Ce qui grossit chaque année (`HistoryData` : présences, inscriptions, messages, rencontres, dons, cultes) n'est pas en entier dans le `/bootstrap` d'un admin : il y reçoit sa part, comme un membre. Une page admin qui montre le reste appelle `useHistory(scope)` et affiche `HistoryPending` tant que `ready` est faux ; ne jamais compter sur ces listes du store sans lui. Routes : `apps/api/src/bootstrap/history.controller.ts`, une liste vide plutôt qu'un 404. Pour les inscriptions, les événements portent les totaux de places. La liste de `events/:id` remplace celle de cet événement, même vide. Attendre `ready` avant tout export ou ajout depuis la liste admin. Les cultes suivent la même règle : un admin reçoit celles depuis `plansSince` (1er du mois dernier) et les siennes. Un écran qui en montre ou en compte de plus anciennes appelle `usePastPlans(besoin)` ; `isBeforePlans` dit si une date est concernée.
- `/bootstrap` n'envoie que ce qui est récent : événements depuis `eventsSince`, rencontres non finies ou finies depuis moins d'un jour, indisponibilités depuis `plansSince` et, pour chacun, ses 6 derniers services (`lastServed`, à changer avec « Déjà servis »). `checkIns` y est toujours vide. Un écran qui montre plus ancien passe par `usePastEvents`, `usePastPlans` ou `useHistory`, avec `HistoryPending` : jamais une liste faussement vide.
- `BootstrapService.load` regroupe les chargements en attente d'un même compte et en fait quatre à la fois ; ne pas le contourner. Mots de passe : toujours par `hashPassword` / `verifyPassword` (`auth/passwords.ts`), jamais argon2 directement dans l'API. La base se quitte dans `onApplicationShutdown`, après les dernières réponses.
- Suivis de parcours : seulement ceux en cours au démarrage ; les finis par `useHistory('pathways/<id>')` (page d'un parcours) ou `people/<id>` (fiche). Annonces : un gestionnaire reçoit celles à traiter, celles dont le dernier jour est depuis `plansSince` et les siennes ; les autres par `useHistory('announcements')`. Attendre `ready` avant tout total, liste vide ou avertissement de suppression. Une nouvelle liste lue en entier s'ajoute à `fullLists` (`store/load.ts`), sinon une réponse ancienne peut effacer ce qui vient d'être enregistré.
- Paroles des chants : jamais dans `/bootstrap`, qui dit seulement `hasLyrics` (admin, « chants », « planning »). Un écran qui les montre passe par `useSongLyrics(id)` ou `usePlanLyrics(plan, open)` ; `sections` ou `list` reste `undefined` tant qu'elles ne sont pas toutes lues : ni formulaire, ni fichier, ni « Paroles manquantes » avant. `SongForm` reçoit `opened`, le chant complet figé à l'ouverture. `sections: []` reste envoyé pour les onglets ouverts avant une mise à jour : ne pas s'en servir. Tests : `lyrics.db`.
- `GET /groups/:id/messages` rend aussi toutes les rencontres du groupe ; `/history/plans` rend aussi les indisponibilités à qui gère le planning.
- Un nouveau type de données : type dans `packages/shared`, modèle Prisma + migration, mapper, endpoint(s), ajout dans `BootstrapData` / `bootstrap.controller.ts`, action du store, et le seed.
- Classes conditionnelles : `cn()` (fusionne les classes Tailwind en conflit).
- Textes visibles en français (y compris les messages d'erreur de l'API), dates via les helpers de `lib/format.ts` (`fr-FR`).
- Un `Intl.DateTimeFormat` utilisé dans une boucle se crée une fois, hors de la fonction : le créer à chaque appel prenait l'essentiel des 1,8 s d'une proposition d'affectations.
- Accessibilité : `aria-label` sur les boutons icône, onglets toujours par `components/ui/Tabs.tsx` (flèches, Début, Fin, panneau relié), fermeture des modales avec Échap.
- Un nouveau module : l'ajouter dans `MODULES` (avec `ready: true`), ajouter sa route dans `app/AdminRoutes.tsx` (administration : fichier jamais envoyé aux membres) ou dans `App.tsx` (portail), et mettre son code dans `apps/web/src/modules/<module>/` et `apps/api/src/<module>/`.
- Fenêtres : toujours par `Modal` ou `lib/useDialog.ts` (focus gardé puis rendu, Échap). Erreurs par `ErrorMessage`, retour par `BackLink`, liste vide par `EmptyCard`, pluriels par `plural`.
- Jours et heures sont toujours ceux de l'église : saisie par `zonedInstant` / `editedInstant`, lecture par `wallClock` / `dayFormatter` / `todayIn` (`lib/churchTime.ts`), affichage par `lib/format.ts`. Un jour sans heure reste un texte AAAA-MM-JJ, jamais une `Date`.
- Un seul `h1` par page, sans saut de niveau ; page introuvable : `EmptyState` avec `page`. Erreur d'un champ : prop `error` de `Field`, qui l'annonce et la relie au champ.
- Grille : toujours `grid-cols-1` avant `lg:` / `xl:grid-cols-…`, sinon elle déborde sur téléphone.
- Toute écriture d'une affectation prend `lockSchedule` (`apps/api/src/common/locks.ts`) puis relit avant d'écrire. Un admin affecte qui il veut : seul un doublon sur le même plan est refusé.
- Un champ texte qui devient une adresse web : `IsWebLink` à la création, `checkNewLink` à la modification (une ancienne valeur inchangée passe). Le refus s'affiche dans le formulaire : l'action du store attend l'API au lieu d'être optimiste. Une liste de liens nommés : `LinksEditor` et `lib/links.ts` côté front, `checkNewLinks` à la modification côté API.
- Dates en toutes lettres : toujours par `lib/format.ts` (il écrit « 1er » et montre l'heure de l'église).
- Un plan n'a pas de lieu : ne rien afficher plutôt qu'une valeur devinée. Sa catégorie est celle de son type (`ServiceType.category`, `culte` par défaut), jamais déduite du nom.
- **Verrous** : tous dans `apps/api/src/common/locks.ts`, avec l'ordre à respecter ; le lire avant d'écrire une transaction. Une nouvelle relation vers `Person` s'ajoute aussi à `lockPeople`.
- Un test en vraie base qui passe par les routes démarre l'API avec `startApi` (`apps/api/src/__tests__/live-api.ts`).
- Un test qui a besoin d'une base s'appelle `*.db.spec.ts` et efface tout ce qu'il crée ; avant de lire le journal, attendre `api.journalWritten()`. Une migration qui transforme des données ajoute un fichier dans `apps/api/src/__tests__/old-data/`, au nom de la migration qui la précède, et une vérification dans `upgrade.e2e.ts`.
- Fiches sans activité (`apps/api/src/people/inactive.ts`) : une nouvelle relation de `Person` y dit si elle compte comme une trace (la compilation l'exige). Jamais d'effacement automatique, et jamais la date d'un don.
- Heures du sabbat : calcul dans `apps/web/src/lib/sunset.ts` et `sabbath.ts`, affichage par `SabbathCard`. Une ville inconnue n'affiche rien : jamais de ville devinée. Une ville ajoutée à `CITIES` ne change plus de nom, il est enregistré.
- Rappels (`apps/api/src/reminders`) : qui et quand dans `rules.ts`, une seule fois grâce à `reminders_sent`. Le message est vide (texte fixe dans `sw.js`) : ne jamais y mettre un nom ou une date. L'adresse d'un appareil est secrète et vient du navigateur : toujours vérifiée par `isPushAddress`, jamais renvoyée ni journalisée.
- Dans un test, une date qui doit rester à venir s'écrit avec `YEAR` (`__tests__/future.ts`), jamais avec une année fixe.
- Un jour AAAA-MM-JJ se vérifie avec `isRealDay` (`apps/api/src/common/days.ts`). Supprimer une fiche fait avancer les listes d'attente (`promote`).
- Dans une transaction, jamais de `Promise.all` : elle n'a qu'une connexion.
- Toute nouvelle route s'ajoute, avec son droit, à la liste de `apps/api/src/__tests__/routes-access.spec.ts`.
- Le pipe commun refuse les caractères que PostgreSQL ne garde pas et les dates inexistantes des champs `@IsDateString` : ne pas refaire ce contrôle dans un module.
- Un `update` Prisma avec `include` passe par `updated()` (`apps/api/src/common/updated.ts`).
- Un nouveau `JournalType` s'ajoute aussi à `TYPE_LABEL` dans `apps/api/src/journal/routes.ts` et dans `journalUtils.ts`.
- Un membre ne reçoit dans `/bootstrap` que les chants des plans où il est affecté, sans paroles ni `hasLyrics` (`songsWhere`, `toSongFor`).
- Un membre ne reçoit que les cultes à venir, ceux de la veille et ceux où il est affecté (`plansWhere`), et des autres fiches seulement `PublicPerson` (le nom ; le statut va seulement à ceux qui choisissent des personnes) : ne rien calculer dans le portail sur tout l'historique.
- Toute création avec un id choisi par l'application passe par `createOnce` (`apps/api/src/common/once.ts`) : un formulaire renvoyé après une coupure rend l'élément déjà créé. Rendre son résultat tel quel (le journal reconnaît un renvoi par `isReplay`) et l'ajouter à `once.db.spec.ts`. Côté web : `save((id) => action(…, id))`, `useSave` garde l'id jusqu'à l'enregistrement ; `renew()` si le texte devient un autre envoi.
- Une écriture répétée à l'identique (réponse perdue) rend le résultat normal sans rien écrire : sous le verrou, `if (checkPrevious(dto, actuel)) return replayed(actuel)` (`common/once.ts`) ; le journal n'a pas de seconde ligne. Ajouter toute nouvelle écriture à `resend.db.spec.ts`. Déplacer d'une place : `MoveDto` et `moved` (`common/move.ts`), l'écran envoie dans `past` le voisin à dépasser.
- Une clé étrangère vers un objet choisi à l'écran s'ajoute à `GONE`, une contrainte unique à `DUPLICATES` (`common/prisma-exception.filter.ts`), pour que le refus dise ce qui manque.
- Prisma lit une ligne puis ce qu'elle désigne : un objet supprimé entre les deux vaut `null`, malgré les types. Pour une lecture seule, utiliser `snapshot` (`common/snapshot.ts`) ; dans une écriture, prévoir ce `null`. Avant de réécrire les types préférés d'une fiche, prendre `holdTypes` après les fiches (`common/locks.ts`).
- Un import passe aussi par `createOnce` : l'application envoie l'`id` de l'import, et chaque élément créé prend `idWithin(id, n)`. La taille des envois d'import se règle dans `common/import-body.ts` (`acceptImports`), commun à `main.ts` et aux tests.
- Un formulaire de modification envoie `changesSince(ouverture, saisie)` (`apps/web/src/lib/changes.ts`), et non tous ses champs. S'il reste affiché après l'enregistrement, il utilise `useOpenForm` (`lib/useOpenForm.ts`). L'API verrouille la ligne puis appelle `checkPrevious` (`apps/api/src/common/previous.ts`) : 409 si un de ces champs a changé entre-temps, sauf s'il contient déjà ce qui est envoyé. L'ajouter à `edits.db.spec.ts`. Une valeur de champ personnalisé porte son propre `previous` (`CustomValueInput`), rempli par `changedValues` et vérifié dans `writeCustomValues`.
- Des champs qui n'ont de sens qu'ensemble (date et heures, chant et tonalité) se déclarent dans le 3e argument de `changesSince` : dès que l'un change, tout le groupe part et se compare. Les trois nombres d'un comptage partent toujours ensemble. Un événement se compare avec `eventFields` (`calendar/rules.ts`) : salles sans ordre, inscriptions sans les places prises.
- Une décision prise sur ce qu'on a lu (accepter ou refuser une annonce) envoie dans `previous` tout ce que l'écran montrait, `null` pour un champ vide, et donne son propre message à `checkPrevious`. `PUT /service-preferences/:personId` : avec `previous`, un champ absent reste inchangé ; sans lui, tout est remplacé. Les questions d'un formulaire se comparent par `revision`, ses autres champs par `previous`.
- Les équipes d'un type et les types d'une équipe sont le même lien, modifié des deux côtés : toute écriture prend `lockServing` et se compare avec `servingFields` (`services/rules.ts`), sans ordre.
- Adresse e-mail d'une fiche : `checkNewEmail` / `isFicheEmail` (`apps/api/src/common/email.ts`), même règle à l'import ; copie côté front dans `personEmail.ts`, à changer ensemble. Une ancienne adresse invalide inchangée est acceptée.
- Une suppression qui efface autre chose passe par `checkLoss` (`common/loss.ts`, paramètre `ConfirmedLossDto`) et `withLossConfirmed` côté web : formulaire, parcours, équipe, type de culte.
- Une donnée ajoutée à l'export des fiches doit revenir identique à l'import : `people-export.db.spec.ts`.
- L'avertissement `pg` « client.query() already executing » vient de Prisma (relations chargées ensemble dans une transaction) : ne pas le contourner.
- Recherche : `SearchInput`. Tri : `byLastName` / `byName` (`lib/format.ts`). Focus après un bouton qui disparaît : `useFocusKeeper`, déjà branché pour toute l'application.

## Déploiement

`docker-compose.prod.yml` (db + api + web) derrière le Caddy de l'hôte ; voir le README. Sauvegarde : `deploy/*.sh`, en sh POSIX pour un serveur Linux ([docs/mise-en-ligne.md](docs/mise-en-ligne.md#sauvegarde-automatique)). Le service worker (`apps/web/public/sw.js`) ne sert que la page hors ligne et les rappels : ne jamais lui faire mettre en cache `/api` ou une page. Les secrets viennent du `.env` (jamais commité ; modèle : `.env.production.example`).

## État d'avancement

- [x] Layout, Accueil, Personnes, Cultes (déroulé minute par minute, équipes et statuts des bénévoles)
- [x] Groupes (liste, inscrits, discussion)
- [x] Agenda & présences (calendrier, check-in rapide)
- [x] Dons (tableau, graphiques, historique, don enregistré par un admin)
- [x] Portail membre (planning, groupes, bouton de don vers SumUp si un lien est réglé)
- [x] Backend NestJS + PostgreSQL, authentification et rôles, temps réel
- [x] Déploiement Docker (compose de prod, Caddy)
- [x] Gestion des comptes (invitations, rôles, réinitialisation et changement de mot de passe)
- [x] Réglages : informations de l'église, liste des administrateurs
- [x] Salles et matériel : réservation depuis un événement, conflits refusés, planning de la semaine
- [x] Import d'événements (CSV, droit « événements ») : règles pures dans `apps/api/src/calendar/event-import.ts` (colonnes reconnues par leur titre, jamais devinées ; heures au fuseau de l'église), lecteur CSV commun avec les fiches. Un doute passe par `warnings`, jamais par une correction silencieuse. Ni salle ni inscription
- [x] Inscriptions aux événements : places, date limite, accompagnants, question, liste d'attente automatique, export CSV, page « Événements » du portail
- [x] Cultes : types et équipes configurables, modèles de déroulé, bibliothèque de chants (paroles en sections, `Song.sections` en JSONB, fonctions pures dans `songText.ts`), indisponibilités des bénévoles et avertissements de conflit
- [x] Trame du culte (`SABBATH_TEMPLATE` dans `common/defaults.ts`) : `posture`, `role`, `leadName`, `needs`, `technicalNotes` et `media` sur `PlanItem` (règles web dans `planItems.ts`). `PATCH /plans/:id/roles` ne change que les lignes qui portent encore l'ancien nom ; `PATCH /plans/:id/items/:itemId/part` est ouvert au membre pour ses propres lignes, avant le début. Dire « culte », jamais « célébration »
- [x] Personnes : import CSV (aperçu, doublons, tout ou rien, 1 000 lignes) et export CSV protégé contre les formules ; lecteur CSV pur dans `apps/api/src/people/csv.ts` (tabulation, UTF-16 et ligne `sep=` compris). Un en-tête ambigu n'est jamais choisi : `columnNotices` le dit, ainsi que toute colonne remplie non importée. Une valeur incertaine passe par `warnings` (téléphone coupé, complété seulement avec `completePhones`), jamais par une correction silencieuse. Foyers dans `import-households.ts` : un nom déjà pris exige un choix (`ImportRequest.households`), jamais deviné
- [x] [Demandes aux départements](docs/demandes-departements.md) — réglages des circuits dans `/settings/requests`, portail dans `/portal/requests`, API `department-requests`. Ne pas placer les demandes dans le chargement initial, le journal général ou les exports admin. Vérifier les destinataires du volet à l’envoi et à la lecture. Aucun transfert des anciens dossiers en cas de réaffectation. La page ne charge que l'ouvert et les accords à venir ; le reste se lit par `GET /department-requests/past/mine` et `/past/inbox`, jamais par `/bootstrap`, `/history/*` ni le stockage local. Les réglages s'enregistrent élément par élément (`PATCH`, une `revision` par département et par circuit). Dans l'historique d'un volet, `by` n'est donné qu'à ses destinataires, jamais à l'auteur. 20 demandes en cours au plus par personne.
- [x] Annonces : proposition depuis le portail, relecture par un admin (accepter, corriger, refuser avec un motif), affichage entre deux dates ; règles dans `apps/api/src/announcements/rules.ts`. Un membre reçoit ses demandes et les annonces acceptées du portail, en cours ou à venir, sans l'auteur ; les passées à la demande par `useHistory('announcements')`, sans le contact. Rangement de la page : `announcementsByPhase`. `changedAt` ne bouge que si le texte lu par les membres change (`changesForMembers`)
- [x] Cultes : vue « Grille » sur 4, 8 ou 12 semaines (`gridUtils.ts`). Abonnement iCalendar personnel (`apps/api/src/calendar/subscription.controller.ts`, format dans `ical.ts`) : une adresse secrète par compte, hash SHA-256 seul en base, jamais écrite dans un log ; elle survit au changement de mot de passe
- [x] Chants : import de fichiers .txt (lus dans le navigateur, `songImport.ts`, puis `POST /songs/import` tout ou rien ; `readHeading` accepte une répétition ou une langue après un titre, `headingsWithMention` liste ce qui n'est pas gardé, et en cas de doute la ligne reste du texte) et paroles d'un plan en .zip (`planLyrics.ts`, `lib/zip.ts` sans dépendance). Liens d'un chant (`Song.links` en JSONB, 10 au plus), à part du lien de chaque arrangement. Tests : `celebrations.db`.
- [x] Foyers (admin seulement : `households` absent du `/bootstrap` d'un membre ; un foyer vide est supprimé, jamais une fiche) et données d'une personne en JSON : `GET /people/:id/data` (admin), `GET /me/data` (soi, sans les notes). Toute nouvelle relation de `Person` s'ajoute dans `apps/api/src/people/personal-data.ts` (un test le vérifie)
- [x] Page publique `/bienvenue` (désactivée par défaut) : table `public_page`, `GET /api/public-page` sans connexion et limité en débit ; le lien de don et les annonces « site » sont deux options séparées, jamais le contact d'une annonce. Ne pas élargir `GET /organization`
- [x] Rencontres des groupes : dates (répétition possible, 26 au plus), réponses présent / absent / peut-être ; `apps/api/src/groups/meetings.controller.ts`, conversion des heures au fuseau de l'église dans `groups/rules.ts`. Le responsable (`Group.leaderId`) et les admins gèrent et voient les noms ; un membre ne reçoit que les totaux et sa réponse
- [x] Cultes : postes ouverts à l'inscription (`OpenPosition`, règles dans `apps/api/src/services/rules.ts`). Fait partie d'une équipe qui porte son étiquette ou en est responsable ; les refus comptent comme places libres et un membre ne reçoit pas ceux des autres (`toPlanFor`)
- [x] Journal des modifications (admin, Réglages) : une ligne par écriture réussie, sans aucun contenu, écrite par un intercepteur global. Toute nouvelle route d'écriture s'ajoute dans `apps/api/src/journal/routes.ts` (un test le vérifie). Pas de purge : durée de conservation à décider par le groupe
- [x] Événements proposés par les membres (`apps/api/src/event-requests`) : 5 demandes en attente au plus par personne, un membre ne reçoit que les siennes ; l'acceptation crée l'événement dans la même transaction, un conflit de salle laisse la demande en attente. Règles communes avec les annonces dans `apps/api/src/common/requests.ts`
- [x] Fusion de deux fiches en double (admin) : aperçu puis `POST /people/:id/merge`, une transaction avec verrous ; règles dans `apps/api/src/people/merge.ts`. Toute nouvelle relation de `Person` s'ajoute aussi dans `apps/api/src/people/merge-relations.ts` (compilation et test le vérifient)
- [x] Arrangements et transposition : table `arrangements` (le premier par position est celui par défaut, jamais zéro ; `Song.key` et `Song.link` en viennent), choix du jour dans `PlanItem.arrangementId` / `songKey` ; supprimer un arrangement fige la tonalité dans les plans. Fonctions pures dans `chords.ts` (notes en quintes) et `chartText.ts` (un accord n'est lu que sur une ligne d'accords ou entre crochets)
- [x] Groupes : entrée libre, sur demande ou confidentielle (`Group.access`). Demandes dans `GroupJoinRequest` (une par personne et par groupe, supprimée dès que la personne est membre), traitées par le responsable ou un admin. Un groupe confidentiel n'existe que pour ses membres et les admins : toute nouvelle route ou donnée liée à un groupe passe par `findVisibleGroup` (`apps/api/src/groups/access.ts`) ou `canSeeGroup` (`groups/rules.ts`), et répond 404 sinon
- [x] Discussions des groupes. Le démarrage contient le dernier message de chaque groupe rejoint. Utiliser `useHistory` avec le périmètre `messages/<id>` dans le portail et attendre `ready`. La route `GET /groups/:id/messages` vérifie la visibilité puis filtre la discussion par appartenance au moment de la lecture. La route admin `GET /history/groups/:id` comprend aussi les rencontres. Trier par date d’envoi puis identifiant.
- [x] Rapport d'utilisation des chants (admin, `/services/songs/report`) : règles dans `songReport.ts`, historique commun avec la page Chants dans `songUsage.ts` ; un chant compte une fois par culte passé. Les jours sont ceux du fuseau de l'application (`timeZone` dans `/bootstrap`, `dayFormatter`). Tout CSV du front passe par `lib/csv.ts`, mêmes règles que `toCsv` de l'API
- [x] Comptage des présents, sans noms (admin seulement : `headcounts` absent du `/bootstrap` d'un membre) : un seul par événement ou culte déjà commencé, supprimé avec lui, jamais additionné aux check-ins. Un événement ou un plan compté ne peut pas passer dans le futur (`checkCountedDate`, `apps/api/src/headcounts/rules.ts`)
- [x] Listes de fiches enregistrées (admin seulement : `personLists` absent du `/bootstrap` d'un membre) : critères seuls, jamais les personnes. Règles dans `apps/api/src/people/lists.ts`, seule source : le front reçoit les ids. Un nouveau critère s'ajoute dans `ListCriteria`, `RULES`, `cleanCriteria`, le DTO et `listUtils.ts`. Groupe ou équipe supprimés : un message, jamais une liste partielle. Une liste se lit dans une transaction `RepeatableRead` (`snapshot`). Ni notes ni dons comme critères
- [x] Liens utiles d'un groupe (`apps/api/src/groups/links.controller.ts`) : titre, adresse, note, jamais de fichier ; 20 au plus par groupe, comptés sous verrou (`lockVisibleGroup`). Le responsable et les admins gèrent ; seuls les membres et les admins les reçoivent (`groupLinks` dans `/bootstrap`). Toute nouvelle adresse web saisie passe par `IsWebLink` (`apps/api/src/common/web-link.ts`)
- [x] Tâches des admins (`apps/api/src/tasks`, admin seulement : `tasks` absent du `/bootstrap` d'un membre ; `GET /me/data` dit seulement s'il en existe, l'export d'un admin les contient). Le démarrage admin reçoit les tâches ouvertes. La page Tâches, les fiches et les Réglages utilisent `useHistory('tasks')` pour la liste entière. Attendre `ready` avant tout avertissement de perte, même si la dernière liste reste affichée après une panne. Confiées à un compte admin (`assigneeId`), pas à une fiche ; fiche supprimée, compte retiré ou rétrogradé : la tâche reste, sans ce lien. Retard calculé au fuseau de l'application (`isLate`, `todayIn` dans `modules/tasks/taskUtils.ts`). Ni rappel, ni répétition
- [x] Préférences des bénévoles (`ServicePreference` : services par mois au plus, types et moments préférés ; changées par la personne et les admins, lues aussi par le délégué « planning ») et proposition d'affectations : `GET /plans/:id/proposal` calcule sans rien enregistrer, `POST` revérifie sous verrou et crée tout ou rien, « en attente ». Règles dans `apps/api/src/services/proposal.ts`, seule source, sans hasard ; une affectation existante, même refusée, n'est jamais remplacée. L'affectation à la main n'est jamais bloquée par ces préférences : la fenêtre « Assigner » les signale (`servicesThatMonth`, `unmetWishes` dans `proposalUtils.ts`, même règle que `obstacle`). Moment d'un culte : `dayMoment` (`apps/api/src/services/rules.ts`), seule règle, à l'heure de l'église ; le front lit `Plan.moment` sans le recalculer. `moments` absent d'une requête : inchangé. `withHousehold` : passe devant quand quelqu'un du foyer sert ce jour-là (`servingHouseholds` dans `proposal.ts`), après les types et moments préférés et sans lever aucun obstacle. Un membre n'apprend jamais rien de son foyer.
- [x] Statistiques sur la communauté (admin, `/people/stats`, `GET /api/stats`) : des totaux, jamais un nom ni un identifiant, et rien sur les dons. Règles dans `apps/api/src/stats/rules.ts` ; âges et participation sur les fiches actives, 60 mois au plus. Un mois sans comptage vaut `null`, jamais zéro ; les comptages ne s'additionnent pas aux check-ins ; pas de courbe des statuts passés (aucun historique). Tout graphique passe par `components/charts/`, toute période de rapport par `lib/period.ts` et `PeriodFields`
- [x] Champs personnalisés des fiches (admin, Réglages ; 20 au plus : texte, date, oui/non, choix ; type fixé à la création). Règles pures dans `apps/api/src/people/custom-fields.ts`, écriture dans `custom-values.ts`, verrous dans `common/locks.ts`. Noms et valeurs ne partent jamais vers un membre, sauf ses propres valeurs dans `GET /me/data`. Toute écriture de valeur prend `holdFields(tx)`, tout changement de champ `lockFields(tx)`, avant de verrouiller une fiche. Pas de ligne `CustomValue` = pas renseigné ; `flag: false` = « Non ». Tests en vraie base : `custom-fields.db.spec.ts`. L'import CSV les reconnaît par leur nom (`importTargets`, clé `custom:<id>` dans `ImportMapping`) avec les règles de la saisie, sans jamais créer de champ ni de choix. Les listes ont des critères sur ces champs (`ListCriteria.custom`, `customProblem` dans `lists.ts`) : champ ou choix supprimé, ou condition vide = un message, jamais une liste élargie
- [x] Formulaires (`apps/api/src/forms`, `modules/forms`) : écrits par un admin, une réponse par membre connecté. Règles pures dans `forms/rules.ts`, sur celles des champs personnalisés. Un membre ne reçoit que les formulaires ouverts et ses réponses, jamais un nombre (`formCounts` : admin) ; brouillon et inconnu donnent le même 404. Répondre prend `holdForm`, changer le formulaire `lockForm`. `Form.revision` avance quand les questions changent : une réponse à une ancienne version est refusée. Effacer des réponses demande `confirmedLoss` égal au nombre exact (`withLossConfirmed` dans le front). Tests : `forms.db`
- [x] Parcours de suivi (`apps/api/src/pathways`, admin et délégué « parcours » ; suivis finis lus à la demande : `pathways` et `pathwayFollowUps` absents du `/bootstrap` d'un membre, qui retrouve les siens dans `GET /me/data`). Règles pures dans `rules.ts`. Un seul suivi en cours par parcours et personne (`active` vaut `true` ou null, jamais false). Tout changement d'étape passe par `lockPathway` puis `lockFollowUp` ; `move` envoie l'étape de départ, donc deux clics n'avancent qu'une fois, le second reçoit le résultat normal. Responsable : `checkAssignee` et `releaseAssigned` (`common/assignee.ts`), communs avec les tâches. Perte à confirmer : `checkLoss` (`common/loss.ts`), commun avec les formulaires. Tests en vraie base : `pathways.db`
