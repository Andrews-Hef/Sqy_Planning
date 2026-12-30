-- CreateEnum
CREATE TYPE "DayMoment" AS ENUM ('morning', 'afternoon', 'evening');

-- AlterTable
ALTER TABLE "service_preferences" ADD COLUMN     "moments" "DayMoment"[] DEFAULT ARRAY[]::"DayMoment"[];
