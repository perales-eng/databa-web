-- CreateEnum
CREATE TYPE "ObjectiveDirection" AS ENUM ('GTE', 'LTE');

-- AlterTable
ALTER TABLE "BehaviorMethod" ADD COLUMN     "objectivesMode" TEXT NOT NULL DEFAULT 'parallel';

-- CreateTable
CREATE TABLE "Objective" (
    "id" TEXT NOT NULL,
    "behaviorMethodId" TEXT NOT NULL,
    "goalId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "direction" "ObjectiveDirection" NOT NULL,
    "targetValue" DOUBLE PRECISION NOT NULL,
    "consecutiveSessions" INTEGER NOT NULL DEFAULT 3,
    "order" INTEGER NOT NULL DEFAULT 0,
    "masteredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Objective_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Objective_behaviorMethodId_idx" ON "Objective"("behaviorMethodId");

-- AddForeignKey
ALTER TABLE "Objective" ADD CONSTRAINT "Objective_behaviorMethodId_fkey" FOREIGN KEY ("behaviorMethodId") REFERENCES "BehaviorMethod"("id") ON DELETE CASCADE ON UPDATE CASCADE;
