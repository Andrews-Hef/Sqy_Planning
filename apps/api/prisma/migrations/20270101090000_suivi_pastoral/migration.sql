-- AlterTable
ALTER TABLE "users" ADD COLUMN     "seesPastoral" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "pastoral_notes" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "authorId" TEXT,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "editedAt" TIMESTAMP(3),

    CONSTRAINT "pastoral_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pastoral_notes_personId_idx" ON "pastoral_notes"("personId");

-- CreateIndex
CREATE INDEX "pastoral_notes_authorId_idx" ON "pastoral_notes"("authorId");

-- AddForeignKey
ALTER TABLE "pastoral_notes" ADD CONSTRAINT "pastoral_notes_personId_fkey" FOREIGN KEY ("personId") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pastoral_notes" ADD CONSTRAINT "pastoral_notes_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
