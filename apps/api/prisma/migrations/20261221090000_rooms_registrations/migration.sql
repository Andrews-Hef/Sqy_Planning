-- CreateEnum
CREATE TYPE "ResourceKind" AS ENUM ('room', 'equipment');

-- CreateEnum
CREATE TYPE "RegistrationStatus" AS ENUM ('confirmed', 'waitlist');

-- AlterTable
ALTER TABLE "events" ADD COLUMN     "capacity" INTEGER,
ADD COLUMN     "maxPerSignup" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "registrationDeadline" DATE,
ADD COLUMN     "registrationEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "registrationQuestion" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "resources" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "ResourceKind" NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "capacity" INTEGER,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "resources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resource_bookings" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "resource_bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "registrations" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "seats" INTEGER NOT NULL DEFAULT 1,
    "answer" TEXT NOT NULL DEFAULT '',
    "status" "RegistrationStatus" NOT NULL DEFAULT 'confirmed',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "registrations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "resource_bookings_resourceId_idx" ON "resource_bookings"("resourceId");

-- CreateIndex
CREATE UNIQUE INDEX "resource_bookings_eventId_resourceId_key" ON "resource_bookings"("eventId", "resourceId");

-- CreateIndex
CREATE INDEX "registrations_eventId_status_createdAt_idx" ON "registrations"("eventId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "registrations_eventId_personId_key" ON "registrations"("eventId", "personId");

-- AddForeignKey
ALTER TABLE "resource_bookings" ADD CONSTRAINT "resource_bookings_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resource_bookings" ADD CONSTRAINT "resource_bookings_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "resources"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_personId_fkey" FOREIGN KEY ("personId") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Consistency checks
ALTER TABLE "events" ADD CONSTRAINT "events_capacity_check" CHECK ("capacity" IS NULL OR "capacity" >= 1);
ALTER TABLE "events" ADD CONSTRAINT "events_maxPerSignup_check" CHECK ("maxPerSignup" >= 1);
ALTER TABLE "resources" ADD CONSTRAINT "resources_quantity_check" CHECK ("quantity" >= 1 AND ("kind" = 'equipment' OR "quantity" = 1));
ALTER TABLE "resources" ADD CONSTRAINT "resources_capacity_check" CHECK ("capacity" IS NULL OR "capacity" >= 1);
ALTER TABLE "resource_bookings" ADD CONSTRAINT "resource_bookings_quantity_check" CHECK ("quantity" >= 1);
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_seats_check" CHECK ("seats" >= 1);
