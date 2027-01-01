-- AlterTable
ALTER TABLE "check_ins" ADD COLUMN     "childCode" TEXT,
ADD COLUMN     "childLeftAt" TIMESTAMP(3),
ADD COLUMN     "childPickedUpBy" TEXT NOT NULL DEFAULT '';
