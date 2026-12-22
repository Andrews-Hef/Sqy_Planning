-- CreateTable
CREATE TABLE "service_preferences" (
    "personId" TEXT NOT NULL,
    "maxPerMonth" INTEGER,

    CONSTRAINT "service_preferences_pkey" PRIMARY KEY ("personId")
);

-- CreateTable
CREATE TABLE "_ServicePreferenceToServiceType" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_ServicePreferenceToServiceType_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "_ServicePreferenceToServiceType_B_index" ON "_ServicePreferenceToServiceType"("B");

-- AddForeignKey
ALTER TABLE "service_preferences" ADD CONSTRAINT "service_preferences_personId_fkey" FOREIGN KEY ("personId") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ServicePreferenceToServiceType" ADD CONSTRAINT "_ServicePreferenceToServiceType_A_fkey" FOREIGN KEY ("A") REFERENCES "service_preferences"("personId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ServicePreferenceToServiceType" ADD CONSTRAINT "_ServicePreferenceToServiceType_B_fkey" FOREIGN KEY ("B") REFERENCES "service_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

