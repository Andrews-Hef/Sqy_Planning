# Faire une demande à un département

**Proposition à discuter en équipe · 23 décembre 2026**
Ce document décrit un parcours envisagé pour le portail membre. La répartition des demandes, les destinataires et les règles de validation restent à décider. Aucune nouvelle fonction n’est activée.

## Un seul point d’entrée pour les membres

Dans le portail, **Faire une demande** ouvre deux chemins. La personne peut choisir directement un département ou décrire son besoin à partir d’une liste. Les questions suivantes dépendent de ses réponses. Avant l’envoi, un récapitulatif indique qui recevra chaque partie de la demande, quelles informations seront transmises et ce qui pourra être publié.

Depuis **Mes demandes**, la personne retrouve l’avancement de chaque volet, les précisions demandées et la réponse de chaque service. Elle peut compléter ou retirer sa demande. Un refus de prêt de matériel, par exemple, ne vaut pas automatiquement refus de la rencontre.

## Exemple de parcours pour une rencontre

1. **Quel est ton besoin ?** Organiser une rencontre. Renseigner un titre, la date, les horaires et le nombre de participants prévu.
2. **Faut-il réserver une salle ou du matériel ?** Si oui, préciser la capacité, les tables et le matériel. Les diacres reçoivent ce volet. L’agenda permet de vérifier les disponibilités.
3. **Y aura-t-il du son, de la vidéo ou une projection ?** Si oui, la technique reçoit les besoins et les heures de montage.
4. **Prévois-tu une intervention pendant le culte ?** Si oui, la liturgie reçoit le créneau souhaité et la durée.
5. **Souhaites-tu faire une annonce ?** Si oui, saisir le texte public, les dates de diffusion et les supports souhaités. La communication peut préparer le texte pendant que les autres équipes étudient la demande.
6. **Qui valide avant diffusion ?** Si une salle est indispensable, sa confirmation peut conditionner la publication. Le comité intervient seulement si une règle décidée par l’équipe le prévoit. La communication relit et valide le texte public avant sa diffusion.

Si la date change, signaler les volets à revalider et suspendre toute diffusion devenue inexacte. Garder la demande d’origine pour que le membre n’ait pas à tout ressaisir.

## Exemples de destinations à configurer

| Besoin choisi | Destinataire proposé | Questions propres à ce parcours |
|---|---|---|
| Soumettre un projet ou demander une décision | Comité | Quelle décision est attendue et pour quelle échéance ? |
| Demander un entretien privé | Pasteur | Comment et quand être rappelé ? Aucun motif détaillé obligatoire. |
| Demander un accompagnement | Anciens | Qui peut prendre contact et par quel moyen ? |
| Réserver une salle ou emprunter du matériel | Diacres | Quand, combien de places, quelles quantités et quelle date de retour ? |
| Faire passer une annonce | Communication | Quel texte, quels supports et quelle période de diffusion ? |
| Intervenir pendant un culte | Liturgie | À quelle date, pour quelle durée et avec quels intervenants ? |
| Préparer le son, la vidéo ou la projection | Technique | Quel équipement et à quelle heure faut-il commencer les essais ? |

Les équipes pourraient ajouter d’autres départements et types de demandes depuis les réglages. Si le membre hésite, proposer une demande d’orientation sans détail privé, avec un destinataire identifié avant l’envoi.

## Ce que chaque équipe verrait

- **À traiter** regroupe les nouvelles demandes du service, les échéances et la personne chargée du suivi.
- **En attente** distingue les précisions demandées au membre et les décisions attendues d’une autre équipe.
- **Agenda** affiche les demandes confirmées et les réservations à vérifier. Une demande en cours ne vaut pas réservation.
- **Terminées** rassemble les demandes acceptées, refusées ou retirées avec la réponse communiquée au membre.

### Pour la communication, une vue « Cette semaine »

Choisir la semaine pour retrouver les annonces à relire et celles dont la période de diffusion chevauche la semaine, y compris celles acceptées le mois précédent. Prévoir des filtres par support et par jour. Une même annonce figure une seule fois dans la synthèse, avec ses différents supports.

Le bouton **Préparer la semaine** réunirait les textes validés par jour et par support. L’équipe pourrait relire la synthèse, copier le texte du culte et prévisualiser ce que verront les membres. Une annonce expirée ou retirée disparaîtrait de la sélection. La publication sur le site public demanderait un choix explicite. Les coordonnées privées et les échanges internes resteraient hors des textes à diffuser.

## Règles à valider avant de développer

- **Destinataires.** Pour chaque type de demande, désigner les personnes habilitées, leurs remplaçants et les champs qu’elles peuvent lire. Si aucune personne habilitée n’est disponible, le signaler avant l’envoi.
- **Confidentialité.** Une demande au pasteur reste dans son circuit privé. Les autres équipes n’en voient ni le texte ni l’existence. Décider séparément de la conservation des données et des accès exceptionnels avant d’ouvrir les parcours sensibles.
- **Ordre des décisions.** Indiquer les étapes en parallèle, celles qui doivent attendre un accord et l’effet d’un refus. Refuser les circuits qui reviennent à leur point de départ.
- **Suivi.** Distinguer réponse au membre et commentaire interne. Prévoir un historique des changements d’état sans recopier le contenu privé. Ne faire apparaître aucun détail sensible dans une notification.

## Par où commencer

Rassemble permet déjà de [proposer et suivre une annonce](../apps/web/src/portal/PortalAnnouncements.tsx), de [la relire et de préparer la projection pour une date](../apps/web/src/modules/announcements/AnnouncementsPage.tsx), de demander un événement et de gérer les réservations. Les formulaires existent aussi. Le routage entre départements et la synthèse hebdomadaire restent à construire.

**Premier essai proposé** avec deux parcours fictifs, « Faire une annonce » et « Organiser une rencontre ». Vérifier qu’une annonce seule ne part qu’à la communication, qu’une rencontre avec salle et son crée deux suivis distincts et qu’aucun texte ne paraît avant validation. Ajouter les parcours confidentiels après accord sur les accès et la conservation.

**Notifications mobiles, piste à étudier.** Le portail est déjà installable. Le [Web Push](https://web.dev/articles/push-notifications-overview) permettrait de prévenir un membre qui le souhaite. Sur [iPhone et iPad à partir de la version 16.4](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/), l’application web doit être ajoutée à l’écran d’accueil et la personne doit accepter les notifications. Prévoir un essai sur iPhone et Android, la désactivation par appareil et la prévention des envois en double. Le choix du canal de rappel reste ouvert.
