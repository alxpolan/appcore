-- AlterTable
ALTER TABLE "OptimizationLogEntry" ADD COLUMN "countries" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
