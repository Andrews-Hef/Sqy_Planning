-- CreateEnum
CREATE TYPE "CustomFieldType" AS ENUM ('text', 'date', 'boolean', 'choice');

-- CreateTable
CREATE TABLE "custom_fields" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "CustomFieldType" NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "custom_fields_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "custom_field_options" (
    "id" TEXT NOT NULL,
    "fieldId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "custom_field_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "custom_values" (
    "personId" TEXT NOT NULL,
    "fieldId" TEXT NOT NULL,
    "text" TEXT,
    "date" DATE,
    "flag" BOOLEAN,
    "optionId" TEXT,

    CONSTRAINT "custom_values_pkey" PRIMARY KEY ("personId","fieldId")
);

-- CreateIndex
CREATE UNIQUE INDEX "custom_fields_name_key" ON "custom_fields"("name");

-- CreateIndex
CREATE INDEX "custom_field_options_fieldId_idx" ON "custom_field_options"("fieldId");

-- CreateIndex
CREATE INDEX "custom_values_fieldId_idx" ON "custom_values"("fieldId");

-- CreateIndex
CREATE INDEX "custom_values_optionId_idx" ON "custom_values"("optionId");

-- AddForeignKey
ALTER TABLE "custom_field_options" ADD CONSTRAINT "custom_field_options_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES "custom_fields"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custom_values" ADD CONSTRAINT "custom_values_personId_fkey" FOREIGN KEY ("personId") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custom_values" ADD CONSTRAINT "custom_values_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES "custom_fields"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custom_values" ADD CONSTRAINT "custom_values_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "custom_field_options"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

