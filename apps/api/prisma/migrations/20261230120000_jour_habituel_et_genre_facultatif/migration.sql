-- AlterTable
ALTER TABLE "people" ALTER COLUMN "gender" DROP NOT NULL;

-- AlterTable
ALTER TABLE "service_types" ADD COLUMN     "defaultWeekday" INTEGER;

-- Le type livré avec les premières installations se tenait le dimanche.
UPDATE "service_types" SET "defaultWeekday" = 0 WHERE "id" = 'st-dimanche';
