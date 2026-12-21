-- Un chant a un ou plusieurs arrangements ; le premier (position la plus basse) est celui par défaut.
CREATE TABLE "arrangements" (
    "id" TEXT NOT NULL,
    "songId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "key" TEXT NOT NULL DEFAULT '',
    "tempo" INTEGER,
    "link" TEXT NOT NULL DEFAULT '',
    "chart" TEXT NOT NULL DEFAULT '',
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "arrangements_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "arrangements_songId_position_idx" ON "arrangements"("songId", "position");

ALTER TABLE "arrangements" ADD CONSTRAINT "arrangements_songId_fkey" FOREIGN KEY ("songId") REFERENCES "songs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Chaque chant existant reçoit un arrangement « Principal » avec sa tonalité et son lien, copiés tels quels (même vides).
INSERT INTO "arrangements" ("id", "songId", "name", "key", "link")
SELECT gen_random_uuid()::text, "id", 'Principal', "key", "link" FROM "songs";

ALTER TABLE "songs" DROP COLUMN "key", DROP COLUMN "link";

-- Choix pour un jour donné. Vides : l'arrangement par défaut et sa tonalité.
ALTER TABLE "plan_items" ADD COLUMN "arrangementId" TEXT, ADD COLUMN "songKey" TEXT;

ALTER TABLE "plan_items" ADD CONSTRAINT "plan_items_arrangementId_fkey" FOREIGN KEY ("arrangementId") REFERENCES "arrangements"("id") ON DELETE SET NULL ON UPDATE CASCADE;
