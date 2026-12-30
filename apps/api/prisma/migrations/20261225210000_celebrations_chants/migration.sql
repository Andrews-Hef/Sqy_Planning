-- AlterTable
ALTER TABLE "service_preferences" ADD COLUMN     "withHousehold" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "service_types" ADD COLUMN     "category" "EventCategory" NOT NULL DEFAULT 'culte';

-- AlterTable
ALTER TABLE "songs" ADD COLUMN     "links" JSONB NOT NULL DEFAULT '[]';

