-- AlterTable
ALTER TABLE "Behavior" ADD COLUMN     "examples" TEXT,
ADD COLUMN     "nonExamples" TEXT,
ADD COLUMN     "topographicalDefinition" TEXT;

-- AlterTable
ALTER TABLE "BehaviorMethod" ADD COLUMN     "baseline" TEXT,
ADD COLUMN     "intensity" TEXT;
