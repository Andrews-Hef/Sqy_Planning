-- CreateTable
CREATE TABLE "public_page" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "intro" TEXT NOT NULL DEFAULT '',
    "schedule" TEXT NOT NULL DEFAULT '',
    "showDonation" BOOLEAN NOT NULL DEFAULT false,
    "showAnnouncements" BOOLEAN NOT NULL DEFAULT false,
    "links" JSONB NOT NULL DEFAULT '[]',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "public_page_pkey" PRIMARY KEY ("id"),
    -- Une seule page publique par instance.
    CONSTRAINT "public_page_singleton" CHECK ("id" = 1)
);

-- La ligne existe dès la migration, page désactivée.
INSERT INTO "public_page" ("id", "updatedAt") VALUES (1, CURRENT_TIMESTAMP);
