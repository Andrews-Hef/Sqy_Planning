-- CreateEnum
CREATE TYPE "AnnouncementKind" AS ENUM ('information', 'priere');

-- AlterTable
ALTER TABLE "announcements" ADD COLUMN     "eventId" TEXT,
ADD COLUMN     "kind" "AnnouncementKind" NOT NULL DEFAULT 'information';

-- CreateIndex
CREATE INDEX "announcements_eventId_idx" ON "announcements"("eventId");

-- AddForeignKey
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
