CREATE TABLE "reminder_devices" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reminder_devices_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "reminder_devices_endpoint_key" ON "reminder_devices"("endpoint");
CREATE INDEX "reminder_devices_userId_idx" ON "reminder_devices"("userId");
ALTER TABLE "reminder_devices" ADD CONSTRAINT "reminder_devices_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TYPE "ReminderKind" AS ENUM ('answer', 'service');

CREATE TABLE "reminders_sent" (
    "assignmentId" TEXT NOT NULL,
    "kind" "ReminderKind" NOT NULL,
    "day" DATE NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reminders_sent_pkey" PRIMARY KEY ("assignmentId","kind","day")
);
ALTER TABLE "reminders_sent" ADD CONSTRAINT "reminders_sent_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "assignments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
