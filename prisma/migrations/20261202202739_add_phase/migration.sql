-- CreateTable
CREATE TABLE "Phase" (
    "id" TEXT NOT NULL,
    "behaviorMethodId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Phase_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Phase_behaviorMethodId_idx" ON "Phase"("behaviorMethodId");

-- AddForeignKey
ALTER TABLE "Phase" ADD CONSTRAINT "Phase_behaviorMethodId_fkey" FOREIGN KEY ("behaviorMethodId") REFERENCES "BehaviorMethod"("id") ON DELETE CASCADE ON UPDATE CASCADE;
