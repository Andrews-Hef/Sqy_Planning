-- Suite, dans le schéma de la version v0.2.0 : ce qui n'existait pas dans v0.1.0. Textes inventés.
UPDATE "organization" SET "name" = 'Église d’essai', "city" = 'Ville inventée';
INSERT INTO "songs" ("id", "title", "author", "key", "link", "lyrics") VALUES
  ('s-1', 'Chant avec paroles', 'Autrice inventée', 'Ré', 'https://exemple.fr/chant', E'Ligne une\n\n  Ligne "deux" \\ fin'),
  ('s-2', 'Chant sans rien', '', '', '', '');
UPDATE "plan_items" SET "songId" = 's-1' WHERE "id" = 'item-2';
UPDATE "teams" SET "leaderId" = 'p-ada' WHERE "id" = 't-son';
INSERT INTO "unavailabilities" ("id", "personId", "startDate", "endDate") VALUES ('i-1', 'p-ada', '2026-02-01', '2026-02-01');
UPDATE "events" SET "registrationEnabled" = true, "capacity" = 10, "maxPerSignup" = 2 WHERE "id" = 'e-1';
INSERT INTO "resources" ("id", "name", "kind", "quantity") VALUES ('r-1', 'Grande salle', 'room', 1), ('r-2', 'Chaises', 'equipment', 50);
INSERT INTO "resource_bookings" ("id", "eventId", "resourceId", "quantity") VALUES ('b-1', 'e-1', 'r-2', 20);
INSERT INTO "registrations" ("id", "eventId", "personId", "seats", "answer") VALUES ('reg-1', 'e-1', 'p-max', 2, 'Ancienne réponse');
