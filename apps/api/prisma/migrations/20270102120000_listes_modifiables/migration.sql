-- Statuts, catégories d'événements et types de groupes : d'énumérations à des listes modifiables dans les Réglages.
-- Les colonnes gardent exactement leurs valeurs : elles deviennent l'id d'un choix.

-- CreateEnum
CREATE TYPE "ChoiceColor" AS ENUM ('slate', 'blue', 'violet', 'pink', 'orange', 'amber', 'teal');

-- AlterTable
ALTER TABLE "people" ALTER COLUMN "status" TYPE TEXT USING "status"::TEXT;

-- AlterTable
ALTER TABLE "service_types" ALTER COLUMN "category" DROP DEFAULT,
ALTER COLUMN "category" TYPE TEXT USING "category"::TEXT,
ALTER COLUMN "category" SET DEFAULT 'culte';

-- AlterTable
ALTER TABLE "groups" ALTER COLUMN "category" TYPE TEXT USING "category"::TEXT;

-- AlterTable
ALTER TABLE "events" ALTER COLUMN "category" TYPE TEXT USING "category"::TEXT;

-- DropEnum
DROP TYPE "MembershipStatus";

-- DropEnum
DROP TYPE "GroupCategory";

-- DropEnum
DROP TYPE "EventCategory";

-- CreateTable
CREATE TABLE "membership_statuses" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" "ChoiceColor" NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "membership_statuses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_categories" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" "ChoiceColor" NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "group_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_categories" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" "ChoiceColor" NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "event_categories_pkey" PRIMARY KEY ("id")
);

-- Les choix d'avant, avec le nom et la couleur qu'ils avaient à l'écran, et « Sympathisant ».
INSERT INTO "membership_statuses" ("id", "name", "color", "position") VALUES
  ('membre', 'Membre', 'blue', 0),
  ('participant', 'Participant régulier', 'violet', 1),
  ('sympathisant', 'Sympathisant', 'teal', 2),
  ('visiteur', 'Visiteur', 'amber', 3),
  ('inactif', 'Inactif', 'slate', 4);

INSERT INTO "group_categories" ("id", "name", "color", "position") VALUES
  ('maison', 'Groupe de maison', 'blue', 0),
  ('jeunes', 'Jeunes', 'pink', 1),
  ('etude', 'Étude biblique', 'violet', 2),
  ('equipe', 'Équipe', 'teal', 3),
  ('formation', 'Formation', 'orange', 4);

INSERT INTO "event_categories" ("id", "name", "color", "position") VALUES
  ('culte', 'Culte', 'violet', 0),
  ('jeunes', 'Jeunes', 'pink', 1),
  ('priere', 'Prière', 'blue', 2),
  ('formation', 'Formation', 'orange', 3),
  ('communaute', 'Vie communautaire', 'teal', 4);

-- CreateIndex
CREATE UNIQUE INDEX "membership_statuses_name_key" ON "membership_statuses"("name");

-- CreateIndex
CREATE UNIQUE INDEX "group_categories_name_key" ON "group_categories"("name");

-- CreateIndex
CREATE UNIQUE INDEX "event_categories_name_key" ON "event_categories"("name");

-- AddForeignKey
ALTER TABLE "people" ADD CONSTRAINT "people_status_fkey" FOREIGN KEY ("status") REFERENCES "membership_statuses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_types" ADD CONSTRAINT "service_types_category_fkey" FOREIGN KEY ("category") REFERENCES "event_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "groups" ADD CONSTRAINT "groups_category_fkey" FOREIGN KEY ("category") REFERENCES "group_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_category_fkey" FOREIGN KEY ("category") REFERENCES "event_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
