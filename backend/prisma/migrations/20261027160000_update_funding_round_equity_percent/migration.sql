-- AlterTable
ALTER TABLE "funding_rounds" ALTER COLUMN "equityPercent" TYPE DECIMAL(5,2);

-- Update existing records to convert fraction representation to percentage (e.g. 0.18 -> 18.00)
UPDATE "funding_rounds" SET "equityPercent" = "equityPercent" * 100 WHERE "equityPercent" IS NOT NULL AND "equityPercent" <= 1.0;
