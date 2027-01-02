-- CreateEnum
CREATE TYPE "ExternalContent" AS ENUM ('events', 'services', 'announcements');

-- CreateTable
CREATE TABLE "api_keys" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contents" "ExternalContent"[],
    "keyHash" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "endDate" DATE,
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "api_keys_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "api_keys_keyHash_key" ON "api_keys"("keyHash");
