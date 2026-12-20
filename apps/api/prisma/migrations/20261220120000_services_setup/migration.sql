
-- AlterTable
ALTER TABLE "plan_items" ADD COLUMN     "songId" TEXT;

-- AlterTable
ALTER TABLE "service_types" ADD COLUMN     "template" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "teams" ADD COLUMN     "leaderId" TEXT;

-- CreateTable
CREATE TABLE "songs" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "author" TEXT NOT NULL DEFAULT '',
    "key" TEXT NOT NULL DEFAULT '',
    "ccli" TEXT NOT NULL DEFAULT '',
    "link" TEXT NOT NULL DEFAULT '',
    "lyrics" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "songs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "unavailabilities" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "reason" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "unavailabilities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_ServiceTypeToTeam" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_ServiceTypeToTeam_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "unavailabilities_personId_idx" ON "unavailabilities"("personId");

-- CreateIndex
CREATE INDEX "_ServiceTypeToTeam_B_index" ON "_ServiceTypeToTeam"("B");

-- AddForeignKey
ALTER TABLE "teams" ADD CONSTRAINT "teams_leaderId_fkey" FOREIGN KEY ("leaderId") REFERENCES "people"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_items" ADD CONSTRAINT "plan_items_songId_fkey" FOREIGN KEY ("songId") REFERENCES "songs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unavailabilities" ADD CONSTRAINT "unavailabilities_personId_fkey" FOREIGN KEY ("personId") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ServiceTypeToTeam" ADD CONSTRAINT "_ServiceTypeToTeam_A_fkey" FOREIGN KEY ("A") REFERENCES "service_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ServiceTypeToTeam" ADD CONSTRAINT "_ServiceTypeToTeam_B_fkey" FOREIGN KEY ("B") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Une indisponibilité finit au plus tôt le jour où elle commence.
ALTER TABLE "unavailabilities" ADD CONSTRAINT "unavailabilities_dates_check" CHECK ("endDate" >= "startDate");

-- Reprise des données : jusqu'ici chaque équipe servait sur tous les types de célébration.
INSERT INTO "_ServiceTypeToTeam" ("A", "B")
SELECT st."id", t."id" FROM "service_types" st CROSS JOIN "teams" t;

-- Le déroulé type du dimanche, écrit en dur jusqu'ici dans l'API, devient le modèle de ce type.
UPDATE "service_types" SET "template" = '[
  {"kind":"header","title":"Accueil","durationMin":0},
  {"kind":"media","title":"Compte à rebours","durationMin":5},
  {"kind":"item","title":"Mot de bienvenue","durationMin":3},
  {"kind":"header","title":"Louange","durationMin":0},
  {"kind":"song","title":"Chant d’ouverture","durationMin":5},
  {"kind":"song","title":"Chant 2","durationMin":5},
  {"kind":"item","title":"Prière","durationMin":3},
  {"kind":"header","title":"Message","durationMin":0},
  {"kind":"item","title":"Lecture biblique","durationMin":4},
  {"kind":"item","title":"Prédication","durationMin":30},
  {"kind":"header","title":"Envoi","durationMin":0},
  {"kind":"song","title":"Chant de réponse","durationMin":5},
  {"kind":"item","title":"Annonces & bénédiction","durationMin":5}
]'::jsonb WHERE "id" = 'st-dimanche';
