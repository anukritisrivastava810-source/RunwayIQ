-- CreateTable
CREATE TABLE "company_financial_baselines" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "currentCash" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "monthlyRevenue" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "monthlyExpenses" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "monthlyPayroll" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "calculatedAvailableCash" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "calculatedMonthlyBurn" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "calculatedRunwayMonths" DECIMAL(5,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "company_financial_baselines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "company_financial_baselines_companyId_key" ON "company_financial_baselines"("companyId");

-- AddForeignKey
ALTER TABLE "company_financial_baselines" ADD CONSTRAINT "company_financial_baselines_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
