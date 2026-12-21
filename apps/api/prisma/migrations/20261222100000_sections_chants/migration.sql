-- Chants en sections : [{ "type": "couplet" | "pre-refrain" | "refrain" | "pont" | "intro" | "fin" | "autre", "number"?: n, "text": "…" }]
ALTER TABLE "songs" ADD COLUMN "sections" JSONB NOT NULL DEFAULT '[]';

-- Les paroles existantes sont conservées telles quelles (sans découpage ni nettoyage) dans une seule section « autre ».
-- Un chant sans paroles garde une liste vide.
UPDATE "songs" SET "sections" = jsonb_build_array(jsonb_build_object('type', 'autre', 'text', "lyrics")) WHERE "lyrics" <> '';

ALTER TABLE "songs" DROP COLUMN "lyrics";
