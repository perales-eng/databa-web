-- AlterTable
ALTER TABLE "BehaviorMethod" ADD COLUMN     "isReduction" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "procedure" TEXT;

-- AlterTable
ALTER TABLE "Objective" ADD COLUMN     "endDate" TIMESTAMP(3),
ADD COLUMN     "isLongTerm" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "startDate" TIMESTAMP(3);
