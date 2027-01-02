-- Données inventées, écrites dans le dernier schéma où statuts et catégories étaient des énumérations : une ligne par valeur.
INSERT INTO "people" ("id", "firstName", "lastName", "status", "tags", "joinedAt") VALUES
  ('p-participant', 'Paul', 'Participant', 'participant', ARRAY[]::TEXT[], '2024-06-01'),
  ('p-inactif', 'Ines', 'Inactive', 'inactif', ARRAY[]::TEXT[], '2024-06-01');
INSERT INTO "groups" ("id", "name", "category") VALUES ('g-jeunes', 'Jeunes', 'jeunes'), ('g-etude', 'Étude', 'etude'), ('g-equipe', 'Équipe', 'equipe'), ('g-formation', 'Formation', 'formation');
INSERT INTO "events" ("id", "title", "category", "start", "durationMin") VALUES
  ('e-jeunes', 'Jeunes', 'jeunes', '2026-02-01 09:30:00', 90),
  ('e-priere', 'Prière', 'priere', '2026-02-01 09:30:00', 90),
  ('e-formation', 'Formation', 'formation', '2026-02-01 09:30:00', 90),
  ('e-communaute', 'Repas', 'communaute', '2026-02-01 09:30:00', 90);
INSERT INTO "service_types" ("id", "name", "defaultTime", "category") VALUES ('st-priere', 'Prière', '19:30', 'priere');
INSERT INTO "person_lists" ("id", "name", "criteria") VALUES ('l-1', 'Participants', '{"status": "participant"}');
