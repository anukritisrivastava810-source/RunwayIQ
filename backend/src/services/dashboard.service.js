import { AnalyticsService } from './analytics.service.js';
import prisma from '../config/prisma.js';

const analyticsService = new AnalyticsService();

const TREASURY_DASHBOARD_TIMEOUT_MS = 2500;

export class DashboardService {
  async _getTreasurySummaryNonBlocking(companyId) {
    let timerId;
    try {
      const treasury = await import('./treasury.service.js').then(m => new m.TreasuryService());
      const timeoutPromise = new Promise((_, reject) => {
        timerId = setTimeout(
          () => reject(new Error('Treasury valuation timed out')),
          TREASURY_DASHBOARD_TIMEOUT_MS,
        );
      });
      return await Promise.race([
        treasury.getPortfolioSummary(companyId, { fxTimeoutMs: 2000 }),
        timeoutPromise,
      ]);
    } catch (_) {
      // Fall back immediately to stored/cached DB asset values if market/FX API is slow or unavailable
      try {
        const assets = (await prisma.treasuryInvestment.findMany({ where: { companyId } })) || [];
        const totalInvested = assets.reduce((sum, a) => sum + Number(a.totalInvested || 0), 0);
        const portfolioValue = assets.reduce(
          (sum, a) => sum + Number(a.currentValue ?? a.totalInvested ?? 0),
          0,
        );
        return {
          portfolioValue: Math.round(portfolioValue * 100) / 100,
          totalInvested: Math.round(totalInvested * 100) / 100,
        };
      } catch (_) {
        return { portfolioValue: 0, totalInvested: 0 };
      }
    } finally {
      if (timerId) clearTimeout(timerId);
    }
  }

  async getDashboard(companyId) {
    const [
      expenses,
      payroll,
      funding,
      baseline,
      treasurySummary,
      deptBreakdown,
      expBreakdown,
    ] = await Promise.all([
      analyticsService.getExpensesData(companyId),
      analyticsService.getPayrollStats(companyId),
      analyticsService.getFundingStats(companyId),
      analyticsService.getFinancialBaseline(companyId),
      this._getTreasurySummaryNonBlocking(companyId),
      analyticsService.getPayrollByDepartment(companyId).catch(() => []),
      analyticsService.getExpensesByCategory(companyId).catch(() => []),
    ]);

    const departmentPayrollBreakdown = Array.isArray(deptBreakdown) ? deptBreakdown : [];
    const expenseCategoryBreakdown = Array.isArray(expBreakdown) ? expBreakdown : [];

    const deptPayrollTotal = departmentPayrollBreakdown.reduce(
      (sum, d) => sum + Number(d.monthlyPayroll || 0),
      0
    );
    const baselinePayroll = Number(baseline?.monthlyPayroll || 0);
    const monthlyPayroll = Math.max(
      Number(payroll?.monthlyPayroll || 0),
      baselinePayroll + deptPayrollTotal
    );
    const totalEmployees = Math.max(
      Number(payroll?.employeeCount || 0),
      departmentPayrollBreakdown.reduce((sum, d) => sum + (Number(d.employeeCount) || 0), 0)
    );

    const baselineCash = Number(baseline?.calculatedAvailableCash || baseline?.currentCash || 0);
    const cash = baselineCash + funding.totalFundingRaised - expenses.totalExpenses;
    const effectiveMonthlyExpenses = expenses.effectiveMonthlyExpenses ?? expenses.currentMonthExpenses;
    const monthlyRevenue = Number(baseline?.monthlyRevenue || 0);
    const grossMonthlyBurn = monthlyPayroll + effectiveMonthlyExpenses;
    const burnRate = Math.max(0, grossMonthlyBurn - monthlyRevenue);
    const runway = burnRate > 0 ? (cash <= 0 ? 0 : cash / burnRate) : Infinity;

    const isRunwayFinite = runway !== Infinity && !Number.isNaN(runway) && burnRate > 0 && runway !== null;
    const computedRunway = isRunwayFinite ? Math.max(0, Number(runway.toFixed(2))) : null;

    return {
      currentCash: cash,
      availableCash: cash,
      totalFundingRaised: funding.totalFundingRaised,
      totalRaised: funding.totalFundingRaised,
      monthlyPayroll,
      monthlyExpenses: effectiveMonthlyExpenses,
      monthlyRevenue,
      grossMonthlyBurn,
      monthlyBurnRate: burnRate,
      monthlyBurn: burnRate,
      remainingRunwayMonths: computedRunway,
      runwayMonths: computedRunway,
      totalEmployees,
      departmentCount: departmentPayrollBreakdown.filter(d => d.department !== 'Unassigned').length,
      totalInvestors: 0,  // This could be fetched from Investor service
      portfolioValue: treasurySummary.portfolioValue || 0,
      treasurySummary,
      totalEquityDiluted: funding.totalEquityDiluted,
      averageMonthlyExpense: expenses.averageExpense,
      cashRemainingAfterPayroll: cash - payroll.monthlyPayroll,
      departmentPayrollBreakdown,
      expenseCategoryBreakdown,
      ...(baseline
        ? {
            financialBaseline: {
              currentCash: Number(baseline.currentCash ?? 0),
              monthlyRevenue,
              monthlyExpenses: Number(baseline.monthlyExpenses ?? 0),
              monthlyPayroll: Number(baseline.monthlyPayroll ?? 0),
              calculatedAvailableCash: Number(baseline.calculatedAvailableCash ?? 0),
              calculatedMonthlyBurn: Number(baseline.calculatedMonthlyBurn ?? 0),
              calculatedRunwayMonths:
                baseline.calculatedRunwayMonths !== null && baseline.calculatedRunwayMonths !== undefined
                  ? Number(baseline.calculatedRunwayMonths)
                  : null,
            },
          }
        : {}),
    };
  }

  async getBurnRate(companyId) {
    const burnRate = await analyticsService.getMonthlyBurnRate(companyId);
    return burnRate;
  }

  async getRunway(companyId) {
    const runway = await analyticsService.getRunwayMonths(companyId);
    return runway;
  }

  async getFundingSummary(companyId) {
    return await analyticsService.getFundingStats(companyId);
  }

  // ==========================================
  // DASHBOARD CHARTS
  // ==========================================

  async getExpenseTrendChart(companyId) {
    const expenses = await analyticsService.getExpensesData(companyId); // This needs historical data
    // Return mock optimized for Flutter charts until full historical aggregation is implemented
    return [
      { month: 'Jan', value: expenses.averageExpense * 0.9 },
      { month: 'Feb', value: expenses.averageExpense * 1.1 },
      { month: 'Mar', value: expenses.currentMonthExpenses }
    ];
  }

  async getPayrollTrendChart(companyId) {
    const payroll = await analyticsService.getMonthlyPayroll(companyId);
    return [
      { month: 'Jan', value: payroll },
      { month: 'Feb', value: payroll },
      { month: 'Mar', value: payroll }
    ];
  }

  async getFundingTrendChart(companyId) {
    return await analyticsService.getFundingByInvestor(companyId);
  }

  async getRunwayProjectionChart(companyId) {
    const runway = await analyticsService.getRunwayMonths(companyId);
    const cash = await analyticsService.getCurrentCash(companyId);
    const burn = await analyticsService.getMonthlyBurnRate(companyId);
    
    const projection = [];
    let currentCash = cash;
    for (let i = 0; i <= Math.min(runway, 12); i++) {
      projection.push({ month: `Month ${i}`, cash: currentCash });
      currentCash -= burn;
    }
    return projection;
  }

  async getDepartmentSpendingChart(companyId) {
    return await analyticsService.getPayrollByDepartment(companyId);
  }

  async getTreasuryAllocationChart(companyId) {
    const treasury = await import('./treasury.service.js').then(m => new m.TreasuryService());
    const summary = await treasury.getPortfolioSummary(companyId);
    return summary.investmentAllocation;
  }

  // ==========================================
  // BURN TREND (Historical)
  // ==========================================

  /**
   * Returns real historical monthly burn data for the given company.
   * Validates that the company exists before delegating to AnalyticsService.
   *
   * @param {string} companyId   UUID of the company.
   * @param {number} [months=6]  Number of months to include.
   * @returns {Promise<{ companyId: string, currency: string, data: object[] }>}
   * @throws {Error} with status 404 when the company does not exist.
   */
  async getBurnTrend(companyId, months = 6) {
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { id: true, currency: true }
    });

    if (!company) {
      const err = new Error(`Company not found: ${companyId}`);
      err.statusCode = 404;
      throw err;
    }

    const data = await analyticsService.getBurnTrend(companyId, months);

    return {
      companyId: company.id,
      currency:  company.currency ?? 'USD',
      data
    };
  }
}
