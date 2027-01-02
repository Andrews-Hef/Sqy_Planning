-- Private messages between two people, blocking, reports to the super-admins, and their notification.

-- AlterTable
ALTER TABLE "reminder_devices" ADD COLUMN     "messages" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "private_conversations" (
    "id" TEXT NOT NULL,
    "firstId" TEXT NOT NULL,
    "secondId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "firstRead" INTEGER NOT NULL DEFAULT 0,
    "secondRead" INTEGER NOT NULL DEFAULT 0,
    "firstBlocked" BOOLEAN NOT NULL DEFAULT false,
    "secondBlocked" BOOLEAN NOT NULL DEFAULT false,
    "firstNotified" BOOLEAN NOT NULL DEFAULT false,
    "secondNotified" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "private_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "private_messages" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "text" TEXT,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "position" SERIAL NOT NULL,

    CONSTRAINT "private_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "private_message_reports" (
    "id" TEXT NOT NULL,
    "messageId" TEXT,
    "authorId" TEXT NOT NULL,
    "reporterId" TEXT,
    "text" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL,
    "reason" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "handledAt" TIMESTAMP(3),
    "handledById" TEXT,

    CONSTRAINT "private_message_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "private_conversations_secondId_idx" ON "private_conversations"("secondId");

-- CreateIndex
CREATE UNIQUE INDEX "private_conversations_firstId_secondId_key" ON "private_conversations"("firstId", "secondId");

-- CreateIndex
CREATE INDEX "private_messages_conversationId_position_idx" ON "private_messages"("conversationId", "position");

-- CreateIndex
CREATE INDEX "private_messages_senderId_idx" ON "private_messages"("senderId");

-- CreateIndex
CREATE UNIQUE INDEX "private_message_reports_messageId_key" ON "private_message_reports"("messageId");

-- CreateIndex
CREATE INDEX "private_message_reports_authorId_idx" ON "private_message_reports"("authorId");

-- CreateIndex
CREATE INDEX "private_message_reports_reporterId_idx" ON "private_message_reports"("reporterId");

-- CreateIndex
CREATE INDEX "private_message_reports_handledById_idx" ON "private_message_reports"("handledById");

-- AddForeignKey
ALTER TABLE "private_conversations" ADD CONSTRAINT "private_conversations_firstId_fkey" FOREIGN KEY ("firstId") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "private_conversations" ADD CONSTRAINT "private_conversations_secondId_fkey" FOREIGN KEY ("secondId") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "private_messages" ADD CONSTRAINT "private_messages_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "private_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "private_messages" ADD CONSTRAINT "private_messages_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "private_message_reports" ADD CONSTRAINT "private_message_reports_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "private_messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "private_message_reports" ADD CONSTRAINT "private_message_reports_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "private_message_reports" ADD CONSTRAINT "private_message_reports_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "people"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "private_message_reports" ADD CONSTRAINT "private_message_reports_handledById_fkey" FOREIGN KEY ("handledById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- One conversation per pair: the smaller id always comes first, in the order of the application (byte by byte). Nobody writes to themselves.
ALTER TABLE "private_conversations" ADD CONSTRAINT "private_conversations_pair_check" CHECK ("firstId" COLLATE "C" < "secondId" COLLATE "C");
