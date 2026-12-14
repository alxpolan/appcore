-- CreateTable
CREATE TABLE "KeywordAdsCoverage" (
    "id" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "term" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "campaignName" TEXT NOT NULL,
    "adGroupId" TEXT NOT NULL,
    "adGroupName" TEXT NOT NULL,
    "matchType" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KeywordAdsCoverage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "KeywordAdsCoverage_appId_term_country_idx" ON "KeywordAdsCoverage"("appId", "term", "country");

-- CreateIndex
CREATE UNIQUE INDEX "KeywordAdsCoverage_appId_term_country_campaignId_adGroupId_key" ON "KeywordAdsCoverage"("appId", "term", "country", "campaignId", "adGroupId");

-- AddForeignKey
ALTER TABLE "KeywordAdsCoverage" ADD CONSTRAINT "KeywordAdsCoverage_appId_fkey" FOREIGN KEY ("appId") REFERENCES "App"("id") ON DELETE CASCADE ON UPDATE CASCADE;
