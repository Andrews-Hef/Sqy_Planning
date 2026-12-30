-- CreateEnum
CREATE TYPE "JournalAction" AS ENUM ('create', 'update', 'delete', 'export');

-- CreateTable
CREATE TABLE "journal_entries" (
    "id" SERIAL NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "authorId" TEXT,
    "action" "JournalAction" NOT NULL,
    "type" TEXT NOT NULL,
    "objectId" TEXT,

    CONSTRAINT "journal_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "journal_entries_createdAt_idx" ON "journal_entries"("createdAt");

-- CreateIndex
CREATE INDEX "journal_entries_type_id_idx" ON "journal_entries"("type", "id");

-- CreateIndex
CREATE INDEX "journal_entries_authorId_id_idx" ON "journal_entries"("authorId", "id");
