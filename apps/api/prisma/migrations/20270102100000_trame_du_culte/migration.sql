-- CreateEnum
CREATE TYPE "PlanPosture" AS ENUM ('sitting', 'standing', 'kneeling', 'sittingStanding');

-- CreateEnum
CREATE TYPE "TechnicalNeed" AS ENUM ('handheldMic', 'headsetMic', 'standMic', 'instrument', 'soundtrack', 'lectern');

-- AlterTable
ALTER TABLE "plan_items" ADD COLUMN     "leadName" TEXT,
ADD COLUMN     "media" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "needs" "TechnicalNeed"[],
ADD COLUMN     "posture" "PlanPosture",
ADD COLUMN     "role" TEXT,
ADD COLUMN     "technicalNotes" TEXT;

-- Le type créé à l'installation et les cultes qui portent son nom prennent le nouveau mot. Un nom choisi par l'église ne change pas.
UPDATE "service_types" SET "name" = 'Culte' WHERE "id" = 'st-celebration' AND "name" = 'Célébration';
UPDATE "plans" SET "title" = 'Culte' WHERE "title" = 'Célébration';
