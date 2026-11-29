-- AlterTable
ALTER TABLE "RevenueCatCustomer" ADD COLUMN "isFamilyShared" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "RevenueCatSubscription" ADD COLUMN "ownership" TEXT NOT NULL DEFAULT 'purchased';
