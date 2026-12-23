# Préparer une playlist ProPresenter depuis Rassemble

**Mission 52 · Étude documentaire du 23 décembre 2026**

**Oui, pour des présentations déjà disponibles dans ProPresenter.** L’[API officielle](https://openapi.propresenter.com/#/Playlist) permet de créer une liste de lecture et d’en définir le contenu. Nous recommandons de commencer par une liste de chants à relire sur le poste de projection. Rassemble ne crée pas encore cette liste. Aucun essai n’a été réalisé sur le poste de l’équipe.

## Ce que l’équipe peut faire dès maintenant

Dans le déroulé de la célébration, choisir **Paroles des chants**. Le [téléchargement](../apps/web/src/modules/services/planLyrics.ts) produit une archive ZIP de fichiers texte numérotés. Un chant prévu deux fois y figure deux fois. Si un chant n’est pas relié à la bibliothèque de Rassemble ou si ses paroles manquent, il garde son numéro sans produire de fichier. L’[aperçu](../apps/web/src/modules/services/PlanLyricsModal.tsx) signale ces omissions. L’archive contient uniquement les chants.

Pour un chant absent de ProPresenter, extraire le fichier texte, puis utiliser [l’import de présentations](https://files.renewedvision.com/propresenter/support/Pro7UserGuide.pdf#page=95). Vérifier les accents, la découpe des diapositives et les reprises. La [spécification publique](https://openapi.propresenter.com/swagger.json) consultée ne décrit aucune commande pour créer ces diapositives à partir d’un texte.

## Comment préparer un premier essai

Sur un **poste d’essai avec une copie de la bibliothèque et des playlists**, utiliser deux présentations fictives, « Chant A » et « Chant B ». Prévoir le déroulé « Chant A → Chant B → Chant A ». Ne rien projeter pendant cet essai.

| Étape | Vérification |
|---|---|
| 1. Vérifier le poste | Noter la version installée et celle de l’API avec `GET /version`. Dans les [réglages réseau](https://support.renewedvision.com/hc/en-us/articles/31606866768147-TCP-IP-Connections-with-ProPresenter-API), ouvrir la documentation du poste et vérifier que les opérations ci-dessous existent. |
| 2. Associer les chants | Lire les [bibliothèques](https://openapi.propresenter.com/#/Library) avec `GET /v1/libraries` puis `GET /v1/library/{library_id}`. Faire confirmer la présentation et l’arrangement souhaités. Conserver l’identifiant de la présentation. En cas d’homonyme ou de chant introuvable, suspendre la création et demander un choix. |
| 3. Créer une liste d’essai | [Créer une playlist](https://openapi.propresenter.com/#/Playlist/playlistCreateTopLevel) avec `POST /v1/playlists`, un nom distinct et le type `playlist`. Conserver l’identifiant retourné. Si la réponse se perd, vérifier les listes existantes avant de recommencer. |
| 4. Remplir la nouvelle liste | [Définir son contenu](https://openapi.propresenter.com/#/Playlist/playlistPut) avec `PUT /v1/playlist/{playlist_id}` en envoyant les trois éléments dans l’ordre. Utiliser uniquement l’identifiant de la liste d’essai, car cette opération peut remplacer son contenu. |
| 5. Contrôler le résultat | Relire la liste avec `GET /v1/playlist/{playlist_id}`, puis l’ouvrir dans ProPresenter. Vérifier les trois positions, les deux occurrences de A, les arrangements et l’absence de modification des autres listes. |

**L’essai est concluant** si la liste affiche A, B, A et pointe vers les bonnes présentations. Refaire le test avec deux présentations de même titre, puis avec un chant absent. Dans les deux cas, vérifier que l’outil demande un choix avant toute écriture.

## Limites et choix technique

- Distinguer l’identifiant de la liste, celui d’une occurrence et celui de la présentation. Dans la [réponse de lecture](https://openapi.propresenter.com/#/Playlist/playlistGet), le champ `presentation_info.presentation_uuid`, quand il est présent, identifie la présentation liée. Deux occurrences peuvent partager cette référence.
- Prévoir un outil local sur le poste de projection. Garder l’API sur le réseau privé et séparer la préparation de la liste des commandes qui lancent la projection.
- Éviter l’écriture directe dans les fichiers de la bibliothèque. Le projet [ProPresenter7-Proto](https://github.com/greyshirtguy/ProPresenter7-Proto) décrit un format non officiel, sans garantie de compatibilité après une mise à jour. Une erreur pourrait rendre une liste illisible.

Les [essais d’import des chants et des annonces](prochaines-taches.md#lot-2--chants-et-propresenter) restent à réaliser séparément.
