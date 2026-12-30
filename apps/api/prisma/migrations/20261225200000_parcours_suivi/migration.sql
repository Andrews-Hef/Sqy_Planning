-- CreateEnum
CREATE TYPE "PathwayOutcome" AS ENUM ('completed', 'stopped');

-- CreateEnum
CREATE TYPE "PathwayEventKind" AS ENUM ('entered', 'completed', 'stopped');

-- CreateTable
CREATE TABLE "pathways" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pathways_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pathway_steps" (
    "id" TEXT NOT NULL,
    "pathwayId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "days" INTEGER,

    CONSTRAINT "pathway_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pathway_follow_ups" (
    "id" TEXT NOT NULL,
    "pathwayId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "stepId" TEXT,
    "enteredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assigneeId" TEXT,
    "active" BOOLEAN DEFAULT true,
    "outcome" "PathwayOutcome",
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "pathway_follow_ups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pathway_events" (
    "id" SERIAL NOT NULL,
    "followUpId" TEXT NOT NULL,
    "kind" "PathwayEventKind" NOT NULL,
    "stepId" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pathway_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pathways_name_key" ON "pathways"("name");

-- CreateIndex
CREATE INDEX "pathway_steps_pathwayId_idx" ON "pathway_steps"("pathwayId");

-- CreateIndex
CREATE INDEX "pathway_follow_ups_personId_idx" ON "pathway_follow_ups"("personId");

-- CreateIndex
CREATE INDEX "pathway_follow_ups_stepId_idx" ON "pathway_follow_ups"("stepId");

-- CreateIndex
CREATE INDEX "pathway_follow_ups_assigneeId_idx" ON "pathway_follow_ups"("assigneeId");

-- CreateIndex
CREATE UNIQUE INDEX "pathway_follow_ups_pathwayId_personId_active_key" ON "pathway_follow_ups"("pathwayId", "personId", "active");

-- CreateIndex
CREATE INDEX "pathway_events_followUpId_idx" ON "pathway_events"("followUpId");

-- CreateIndex
CREATE INDEX "pathway_events_stepId_idx" ON "pathway_events"("stepId");

-- AddForeignKey
ALTER TABLE "pathway_steps" ADD CONSTRAINT "pathway_steps_pathwayId_fkey" FOREIGN KEY ("pathwayId") REFERENCES "pathways"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pathway_follow_ups" ADD CONSTRAINT "pathway_follow_ups_pathwayId_fkey" FOREIGN KEY ("pathwayId") REFERENCES "pathways"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pathway_follow_ups" ADD CONSTRAINT "pathway_follow_ups_personId_fkey" FOREIGN KEY ("personId") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pathway_follow_ups" ADD CONSTRAINT "pathway_follow_ups_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "pathway_steps"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pathway_follow_ups" ADD CONSTRAINT "pathway_follow_ups_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pathway_events" ADD CONSTRAINT "pathway_events_followUpId_fkey" FOREIGN KEY ("followUpId") REFERENCES "pathway_follow_ups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pathway_events" ADD CONSTRAINT "pathway_events_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "pathway_steps"("id") ON DELETE SET NULL ON UPDATE CASCADE;

