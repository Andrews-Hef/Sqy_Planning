-- AlterTable
ALTER TABLE "announcements" ADD COLUMN     "notifiedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "reminder_devices" ADD COLUMN     "announcements" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "auth" TEXT,
ADD COLUMN     "p256dh" TEXT,
ADD COLUMN     "services" BOOLEAN NOT NULL DEFAULT true;

-- Les annonces déjà acceptées ne sont pas nouvelles : aucune notification pour elles.
UPDATE "announcements" SET "notifiedAt" = CURRENT_TIMESTAMP WHERE "status" = 'accepted';
