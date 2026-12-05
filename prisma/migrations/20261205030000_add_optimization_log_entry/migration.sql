-- CreateEnum
CREATE TYPE "OptimizationLogLane" AS ENUM ('PRICE', 'ADS', 'POSTHOG', 'DESIGN');

-- CreateTable
CREATE TABLE "OptimizationLogEntry" (
    "id" TEXT NOT NULL,
    "bundleId" TEXT NOT NULL,
    "lane" "OptimizationLogLane" NOT NULL,
    "label" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OptimizationLogEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OptimizationLogEntry_bundleId_lane_startDate_idx" ON "OptimizationLogEntry"("bundleId", "lane", "startDate");
