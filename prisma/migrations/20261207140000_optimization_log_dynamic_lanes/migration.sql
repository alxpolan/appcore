-- AlterTable
ALTER TABLE "OptimizationLogEntry" ALTER COLUMN "lane" TYPE TEXT USING "lane"::TEXT;

-- DropType
DROP TYPE "OptimizationLogLane";

-- CreateTable
CREATE TABLE "OptimizationLogLaneConfig" (
    "id" TEXT NOT NULL,
    "bundleId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "darkColor" TEXT NOT NULL,
    "darkText" BOOLEAN NOT NULL DEFAULT false,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OptimizationLogLaneConfig_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OptimizationLogLaneConfig_bundleId_key_key" ON "OptimizationLogLaneConfig"("bundleId", "key");

-- CreateIndex
CREATE INDEX "OptimizationLogLaneConfig_bundleId_order_idx" ON "OptimizationLogLaneConfig"("bundleId", "order");
