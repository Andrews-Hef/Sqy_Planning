-- Données inventées, écrites dans le schéma de la version v0.1.0 (jusqu'à la migration qui donne son nom au fichier).
INSERT INTO "people" ("id", "firstName", "lastName", "gender", "email", "birthdate", "status", "tags", "joinedAt", "notes") VALUES
  ('p-ada', 'Ada', 'Ancienne', 'F', 'ada@exemple.fr', '1980-02-29', 'membre', ARRAY['Accueil'], '2020-01-01', 'Note de suivi'),
  ('p-max', 'Max', 'Ancien', 'M', '', NULL, 'visiteur', ARRAY[]::TEXT[], '2024-06-01', NULL);
INSERT INTO "users" ("id", "email", "passwordHash", "role", "personId", "tokenVersion") VALUES
  ('u-ada', 'ada@exemple.fr', 'remplacé par le test', 'admin', 'p-ada', 3),
  ('u-max', 'max@exemple.fr', NULL, 'member', 'p-max', 0);
INSERT INTO "teams" ("id", "name", "tag", "positions", "sortOrder") VALUES
  ('t-accueil', 'Accueil', 'Accueil', ARRAY['Entrée', 'Café'], 0),
  ('t-son', 'Son', 'Son', ARRAY['Console'], 1);
INSERT INTO "service_types" ("id", "name", "defaultTime") VALUES ('st-dimanche', 'Dimanche', '10:30'), ('st-autre', 'Soirée', '19:30');
INSERT INTO "plans" ("id", "serviceTypeId", "title", "date") VALUES ('plan-1', 'st-dimanche', 'Ancienne célébration', '2026-01-04 09:30:00');
INSERT INTO "plan_items" ("id", "planId", "position", "kind", "title", "durationMin", "personId") VALUES
  ('item-1', 'plan-1', 0, 'header', 'Accueil', 0, NULL),
  ('item-2', 'plan-1', 1, 'song', 'Chant', 5, 'p-ada');
INSERT INTO "assignments" ("id", "planId", "personId", "teamId", "position", "status") VALUES ('a-1', 'plan-1', 'p-ada', 't-accueil', 'Café', 'confirmed');
INSERT INTO "groups" ("id", "name", "category", "leaderId") VALUES ('g-1', 'Ancien groupe', 'maison', 'p-ada');
INSERT INTO "group_members" ("groupId", "personId") VALUES ('g-1', 'p-ada'), ('g-1', 'p-max');
INSERT INTO "group_messages" ("id", "groupId", "personId", "text") VALUES ('m-1', 'g-1', 'p-max', 'Ancien message');
INSERT INTO "events" ("id", "title", "category", "start", "durationMin") VALUES ('e-1', 'Ancien événement', 'culte', '2026-01-04 09:30:00', 90);
INSERT INTO "check_ins" ("id", "personId", "eventId", "eventName", "date") VALUES ('c-1', 'p-max', 'e-1', 'Ancien événement', '2026-01-04 09:30:00');
INSERT INTO "donations" ("id", "personId", "amount", "fund", "method", "date") VALUES ('d-1', 'p-ada', 12.34, 'missions', 'cheque', '2026-01-04 12:00:00'), ('d-2', NULL, 5, 'offrandes', 'especes', '2026-01-04 12:00:00');
