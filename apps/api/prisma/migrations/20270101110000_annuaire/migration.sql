-- CreateTable
CREATE TABLE "directory_entries" (
    "userId" TEXT NOT NULL,
    "showPhone" BOOLEAN NOT NULL DEFAULT false,
    "showEmail" BOOLEAN NOT NULL DEFAULT false,
    "showCity" BOOLEAN NOT NULL DEFAULT false,
    "showBirthday" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "directory_entries_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "directory_entries" ADD CONSTRAINT "directory_entries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
