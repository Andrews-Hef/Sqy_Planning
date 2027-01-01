-- CreateTable
CREATE TABLE "files" (
    "id" TEXT NOT NULL,
    "songId" TEXT,
    "groupId" TEXT,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "files_pkey" PRIMARY KEY ("id"),
    -- Un chant ou un groupe, jamais les deux ni aucun.
    CONSTRAINT "files_owner_check" CHECK (("songId" IS NULL) <> ("groupId" IS NULL))
);

-- CreateTable
CREATE TABLE "file_contents" (
    "fileId" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,

    CONSTRAINT "file_contents_pkey" PRIMARY KEY ("fileId")
);

-- PDF et audio sont déjà compressés : PostgreSQL ne perd pas de temps à essayer.
ALTER TABLE "file_contents" ALTER COLUMN "bytes" SET STORAGE EXTERNAL;

-- CreateIndex
CREATE INDEX "files_songId_idx" ON "files"("songId");

-- CreateIndex
CREATE INDEX "files_groupId_idx" ON "files"("groupId");

-- AddForeignKey
ALTER TABLE "files" ADD CONSTRAINT "files_songId_fkey" FOREIGN KEY ("songId") REFERENCES "songs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "files" ADD CONSTRAINT "files_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "file_contents" ADD CONSTRAINT "file_contents_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "files"("id") ON DELETE CASCADE ON UPDATE CASCADE;
