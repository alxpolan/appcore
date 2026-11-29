-- CreateTable
CREATE TABLE "PaywallTimingAnalysis" (
    "id" TEXT NOT NULL,
    "bundleId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "anchorEvent" TEXT NOT NULL,
    "bucketBoundariesSeconds" JSONB NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaywallTimingAnalysis_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PaywallTimingAnalysis_bundleId_sortOrder_idx" ON "PaywallTimingAnalysis"("bundleId", "sortOrder");
