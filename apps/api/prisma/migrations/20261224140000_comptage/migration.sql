-- CreateTable
CREATE TABLE "headcounts" (
    "id" TEXT NOT NULL,
    "eventId" TEXT,
    "planId" TEXT,
    "total" INTEGER NOT NULL,
    "adults" INTEGER,
    "children" INTEGER,

    CONSTRAINT "headcounts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "headcounts_eventId_key" ON "headcounts"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "headcounts_planId_key" ON "headcounts"("planId");

-- AddForeignKey
ALTER TABLE "headcounts" ADD CONSTRAINT "headcounts_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "headcounts" ADD CONSTRAINT "headcounts_planId_fkey" FOREIGN KEY ("planId") REFERENCES "plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Règles que Prisma ne sait pas écrire dans le schéma (un NULL laisse passer la règle qui le concerne).
ALTER TABLE "headcounts"
    ADD CONSTRAINT "headcounts_one_target_check" CHECK (num_nonnulls("eventId", "planId") = 1),
    ADD CONSTRAINT "headcounts_total_check" CHECK ("total" >= 0),
    ADD CONSTRAINT "headcounts_adults_check" CHECK ("adults" BETWEEN 0 AND "total"),
    ADD CONSTRAINT "headcounts_children_check" CHECK ("children" BETWEEN 0 AND "total"),
    ADD CONSTRAINT "headcounts_detail_check" CHECK ("adults" + "children" = "total");
