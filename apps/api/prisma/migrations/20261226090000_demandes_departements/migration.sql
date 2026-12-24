-- CreateEnum
CREATE TYPE "DepartmentRequestState" AS ENUM ('pending', 'clarify', 'accepted', 'rejected', 'withdrawn');

-- CreateTable
CREATE TABLE "department_request_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "departments" JSONB NOT NULL DEFAULT '[]',
    "circuits" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "department_request_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "department_requests" (
    "id" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "circuitName" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "eventDate" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "department_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "department_request_parts" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "departmentId" TEXT NOT NULL,
    "departmentName" TEXT NOT NULL,
    "recipientIds" TEXT[],
    "questions" TEXT[],
    "answers" TEXT[],
    "requires" TEXT[],
    "state" "DepartmentRequestState" NOT NULL DEFAULT 'pending',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "history" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "department_request_parts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "department_requests_authorId_idx" ON "department_requests"("authorId");
CREATE UNIQUE INDEX "department_request_parts_requestId_position_key" ON "department_request_parts"("requestId", "position");
CREATE UNIQUE INDEX "department_request_parts_requestId_departmentId_key" ON "department_request_parts"("requestId", "departmentId");
CREATE INDEX "department_request_parts_departmentId_idx" ON "department_request_parts"("departmentId");
CREATE INDEX "department_request_parts_recipientIds_idx" ON "department_request_parts" USING GIN ("recipientIds");

-- AddForeignKey
ALTER TABLE "department_requests" ADD CONSTRAINT "department_requests_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "department_request_parts" ADD CONSTRAINT "department_request_parts_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "department_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
