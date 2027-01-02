-- Following the order of service live: where the service stands, kept on the plan.
ALTER TABLE "plans" ADD COLUMN "liveItemId" TEXT,
ADD COLUMN "liveStartedAt" TIMESTAMP(3),
ADD COLUMN "liveItemStartedAt" TIMESTAMP(3),
ADD COLUMN "liveEndedAt" TIMESTAMP(3),
ADD COLUMN "liveLeftStartedAt" TIMESTAMP(3);
