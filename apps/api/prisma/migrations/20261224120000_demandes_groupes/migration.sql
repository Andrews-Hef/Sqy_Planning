-- CreateEnum
CREATE TYPE "GroupAccess" AS ENUM ('open', 'request', 'confidential');

-- CreateEnum
CREATE TYPE "JoinRequestStatus" AS ENUM ('pending', 'rejected');

-- AlterTable
ALTER TABLE "groups" ADD COLUMN     "access" "GroupAccess" NOT NULL DEFAULT 'open';

-- CreateTable
CREATE TABLE "group_join_requests" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "message" TEXT NOT NULL DEFAULT '',
    "status" "JoinRequestStatus" NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),

    CONSTRAINT "group_join_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "group_join_requests_personId_idx" ON "group_join_requests"("personId");

-- CreateIndex
CREATE UNIQUE INDEX "group_join_requests_groupId_personId_key" ON "group_join_requests"("groupId", "personId");

-- AddForeignKey
ALTER TABLE "group_join_requests" ADD CONSTRAINT "group_join_requests_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_join_requests" ADD CONSTRAINT "group_join_requests_personId_fkey" FOREIGN KEY ("personId") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;
