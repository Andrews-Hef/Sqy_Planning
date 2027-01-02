-- AlterTable
ALTER TABLE "events" ADD COLUMN     "seriesId" TEXT;

-- CreateIndex
CREATE INDEX "events_seriesId_idx" ON "events"("seriesId");
