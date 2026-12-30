-- CreateTable
CREATE TABLE "group_links" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "group_links_groupId_idx" ON "group_links"("groupId");

-- AddForeignKey
ALTER TABLE "group_links" ADD CONSTRAINT "group_links_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;
