-- CreateTable
CREATE TABLE "organization" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "name" TEXT NOT NULL DEFAULT 'Mon église',
    "city" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "website" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "organization_pkey" PRIMARY KEY ("id"),
    -- Une seule organisation par instance.
    CONSTRAINT "organization_singleton" CHECK ("id" = 1)
);

-- La ligne existe dès la migration : l'API n'a jamais à la créer.
INSERT INTO "organization" ("id", "updatedAt") VALUES (1, CURRENT_TIMESTAMP);
