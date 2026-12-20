-- CreateTable
CREATE TABLE "AppRatingSummary" (
    "id" TEXT NOT NULL,
    "bundleId" TEXT NOT NULL,
    "storefront" TEXT NOT NULL,
    "reviewCount" INTEGER NOT NULL,
    "ratingCount" INTEGER NOT NULL,
    "ratingOneCount" INTEGER NOT NULL,
    "ratingTwoCount" INTEGER NOT NULL,
    "ratingThreeCount" INTEGER NOT NULL,
    "ratingFourCount" INTEGER NOT NULL,
    "ratingFiveCount" INTEGER NOT NULL,
    "averageRating" DOUBLE PRECISION NOT NULL,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppRatingSummary_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AppRatingSummary_bundleId_idx" ON "AppRatingSummary"("bundleId");

-- CreateIndex
CREATE UNIQUE INDEX "AppRatingSummary_bundleId_storefront_key" ON "AppRatingSummary"("bundleId", "storefront");
