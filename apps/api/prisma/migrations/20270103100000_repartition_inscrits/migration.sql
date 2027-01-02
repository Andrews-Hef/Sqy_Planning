-- CreateTable
CREATE TABLE "allocations" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shown" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "allocation_slots" (
    "id" TEXT NOT NULL,
    "allocationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "capacity" INTEGER,
    "position" INTEGER NOT NULL,

    CONSTRAINT "allocation_slots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "allocation_placements" (
    "allocationId" TEXT NOT NULL,
    "registrationId" TEXT NOT NULL,
    "slotId" TEXT NOT NULL,

    CONSTRAINT "allocation_placements_pkey" PRIMARY KEY ("allocationId","registrationId")
);

-- CreateIndex
CREATE INDEX "allocations_eventId_idx" ON "allocations"("eventId");

-- CreateIndex
CREATE INDEX "allocation_slots_allocationId_position_idx" ON "allocation_slots"("allocationId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "allocation_slots_id_allocationId_key" ON "allocation_slots"("id", "allocationId");

-- CreateIndex
CREATE INDEX "allocation_placements_slotId_idx" ON "allocation_placements"("slotId");

-- CreateIndex
CREATE INDEX "allocation_placements_registrationId_idx" ON "allocation_placements"("registrationId");

-- AddForeignKey
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allocation_slots" ADD CONSTRAINT "allocation_slots_allocationId_fkey" FOREIGN KEY ("allocationId") REFERENCES "allocations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allocation_placements" ADD CONSTRAINT "allocation_placements_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "registrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allocation_placements" ADD CONSTRAINT "allocation_placements_slotId_allocationId_fkey" FOREIGN KEY ("slotId", "allocationId") REFERENCES "allocation_slots"("id", "allocationId") ON DELETE CASCADE ON UPDATE CASCADE;

