-- CreateEnum
CREATE TYPE "AutomationTrigger" AS ENUM ('newVisitor', 'newMember', 'formResponse');

-- CreateTable
CREATE TABLE "automations" (
    "id" TEXT NOT NULL,
    "trigger" "AutomationTrigger" NOT NULL,
    "formId" TEXT,
    "title" TEXT NOT NULL,
    "days" INTEGER,
    "assigneeId" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "automations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "automations_trigger_idx" ON "automations"("trigger");

-- CreateIndex
CREATE INDEX "automations_formId_idx" ON "automations"("formId");

-- CreateIndex
CREATE INDEX "automations_assigneeId_idx" ON "automations"("assigneeId");

-- AddForeignKey
ALTER TABLE "automations" ADD CONSTRAINT "automations_formId_fkey" FOREIGN KEY ("formId") REFERENCES "forms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automations" ADD CONSTRAINT "automations_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
