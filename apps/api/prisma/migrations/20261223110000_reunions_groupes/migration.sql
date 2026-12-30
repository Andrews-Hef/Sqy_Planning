-- CreateEnum
CREATE TYPE "MeetingAnswer" AS ENUM ('yes', 'no', 'maybe');

-- CreateTable
CREATE TABLE "group_meetings" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "start" TIMESTAMP(3) NOT NULL,
    "end" TIMESTAMP(3) NOT NULL,
    "location" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "cancelled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_meetings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_meeting_responses" (
    "meetingId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "answer" "MeetingAnswer" NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "group_meeting_responses_pkey" PRIMARY KEY ("meetingId","personId")
);

-- CreateIndex
CREATE INDEX "group_meetings_groupId_start_idx" ON "group_meetings"("groupId", "start");

-- CreateIndex
CREATE INDEX "group_meeting_responses_personId_idx" ON "group_meeting_responses"("personId");

-- AddForeignKey
ALTER TABLE "group_meetings" ADD CONSTRAINT "group_meetings_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_meeting_responses" ADD CONSTRAINT "group_meeting_responses_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "group_meetings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_meeting_responses" ADD CONSTRAINT "group_meeting_responses_personId_fkey" FOREIGN KEY ("personId") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

