import prisma from '../config/prisma.js';

/**
 * AnalyticsService handles all deep data aggregations using Prisma.
 * All calculations are dynamic and real-time.
 */
export class AnalyticsService {
  
  async getFinancialBaseline(companyId) {
    if (!prisma.companyFinancialBaseline?.findUnique) {
      return null;
    }
    const baseline = await prisma.companyFinancialBaseline.findUnique({
      where: { companyId }
    });
    return baseline || null;
  }

  // ==========================================
  // PAYROLL ENGINE
  // ==========================================

  /**
   * Calculates the total monthly payroll.
   * Formula: baseline.monthlyPayroll + (SUM(Employee.annualSalary) / 12)
   */
  async getMonthlyPayroll(companyId) {
    const [result, baseline] = await Promise.all([
      prisma.employee.aggregate({
        where: { companyId, status: 'ACTIVE' },
        _sum: { annualSalary: true }
      }),
      this.getFinancialBaseline(companyId),
    ]);
    const annualTotal = Number(result?._sum?.annualSalary || 0);
    return Number(baseline?.monthlyPayroll || 0) + (annualTotal / 12);
  }

  /**
   * Retrieves comprehensive payroll statistics
   */
  async getPayrollStats(companyId) {
    const [result, baseline] = await Promise.all([
      prisma.employee.aggregate({
        where: { companyId, status: 'ACTIVE' },
        _sum: { annualSalary: true },
        _max: { annualSalary: true },
        _min: { annualSalary: true },
        _avg: { annualSalary: true },
        _count: { id: true }
      }),
      this.getFinancialBaseline(companyId),
    ]);
    const baselinePayroll = Number(baseline?.monthlyPayroll || 0);

    const annualTotal = Number(result?._sum?.annualSalary || 0);
    return {
      monthlyPayroll: baselinePayroll + (annualTotal / 12),
      annualPayroll: annualTotal + (baselinePayroll * 12),
      highestSalary: Number(result?._max?.annualSalary || 0),
      lowestSalary: Number(result?._min?.annualSalary || 0),
      averageSalary: Number(result?._avg?.annualSalary || 0),
      employeeCount: Number(result?._count?.id || 0)
    };
  }

  /**
   * Groups active payroll distribution by department with employee count and share percentage.
   * Employees without an assigned department are grouped under "Unassigned".
   */
  async getPayrollByDepartment(companyId) {
    const employees = (await prisma.employee.findMany({
      where: { companyId, status: 'ACTIVE' },
      include: { department: true }
    })) || [];

    const deptMap = {};
    let totalMonthlyPayroll = 0;

    employees.forEach(emp => {
      const rawName = emp.department?.name;
      const deptName = (typeof rawName === 'string' && rawName.trim().length > 0)
        ? rawName.trim()
        : 'Unassigned';
      const monthly = Number(emp.annualSalary || 0) / 12;

      if (!deptMap[deptName]) {
        deptMap[deptName] = {
          department: deptName,
          employeeCount: 0,
          monthlyPayroll: 0,
        };
      }
      deptMap[deptName].employeeCount += 1;
      deptMap[deptName].monthlyPayroll += monthly;
      totalMonthlyPayroll += monthly;
    });

    return Object.values(deptMap)
      .map(entry => ({
        department: entry.department,
        employeeCount: entry.employeeCount,
        monthlyPayroll: Math.round(entry.monthlyPayroll * 100) / 100,
        sharePercent: totalMonthlyPayroll > 0
          ? Math.round((entry.monthlyPayroll / totalMonthlyPayroll) * 10000) / 100
          : 0,
      }))
      .sort((a, b) => b.monthlyPayroll - a.monthlyPayroll);
  }

  // ==========================================
  // EXPENSE ANALYTICS
  // ==========================================

  async _getNormalizedRecordedMonthlyExpenses(companyId, fallbackCurrentMonthAmount = null) {
    const recurringGroups = prisma.expense.groupBy
      ? await prisma.expense.groupBy({
          by: ['recurrence'],
          where: {
            companyId,
            recurrence: { in: ['WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY'] }
          },
          _sum: { amount: true }
        })
      : null;

    if (Array.isArray(recurringGroups) && recurringGroups.length > 0) {
      const now = new Date();
      const firstDayCurrent = new Date(now.getFullYear(), now.getMonth(), 1);
      const oneTimeCurrent = await prisma.expense.aggregate({
        where: {
          companyId,
          recurrence: 'ONE_TIME',
          expenseDate: { gte: firstDayCurrent }
        },
        _sum: { amount: true }
      });

      const recurringNormalized = recurringGroups.reduce((sum, g) => {
        return sum + this._normaliseMonthlyExpense(Number(g._sum?.amount || 0), g.recurrence);
      }, 0);

      return recurringNormalized + Number(oneTimeCurrent?._sum?.amount || 0);
    }

    if (fallbackCurrentMonthAmount !== null) {
      return fallbackCurrentMonthAmount;
    }

    const now = new Date();
    const firstDayCurrent = new Date(now.getFullYear(), now.getMonth(), 1);

    const expenses = await prisma.expense.aggregate({
      where: {
        companyId,
        expenseDate: { gte: firstDayCurrent }
      },
      _sum: { amount: true }
    });

    return Number(expenses?._sum?.amount || 0);
  }

  /**
   * Calculates expenses for a specific period or total
   */
  async getExpensesData(companyId) {
    const now = new Date();
    const firstDayCurrent = new Date(now.getFullYear(), now.getMonth(), 1);
    const firstDayPrev = new Date(now.getFullYear(), now.getMonth() - 1, 1);

    const [total, currentMonth, prevMonth, stats, baseline, recurringGroups] = await Promise.all([
      prisma.expense.aggregate({ where: { companyId }, _sum: { amount: true } }),
      prisma.expense.aggregate({ where: { companyId, expenseDate: { gte: firstDayCurrent } }, _sum: { amount: true } }),
      prisma.expense.aggregate({ where: { companyId, expenseDate: { gte: firstDayPrev, lt: firstDayCurrent } }, _sum: { amount: true } }),
      prisma.expense.aggregate({
        where: { companyId },
        _avg: { amount: true },
        _max: { amount: true },
        _min: { amount: true }
      }),
      this.getFinancialBaseline(companyId),
      prisma.expense.groupBy
        ? prisma.expense.groupBy({
            by: ['recurrence'],
            where: {
              companyId,
              recurrence: { in: ['WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY'] }
            },
            _sum: { amount: true }
          })
        : Promise.resolve(null),
    ]);

    const currentMonthAmount = Number(currentMonth._sum.amount || 0);
    let recordedNormalized = currentMonthAmount;
    if (Array.isArray(recurringGroups) && recurringGroups.length > 0) {
      const oneTimeCurrent = await prisma.expense.aggregate({
        where: {
          companyId,
          recurrence: 'ONE_TIME',
          expenseDate: { gte: firstDayCurrent }
        },
        _sum: { amount: true }
      });
      const recurringTotal = recurringGroups.reduce((sum, g) => {
        return sum + this._normaliseMonthlyExpense(Number(g._sum?.amount || 0), g.recurrence);
      }, 0);
      recordedNormalized = recurringTotal + Number(oneTimeCurrent?._sum?.amount || 0);
    }

    return {
      totalExpenses: Number(total._sum.amount || 0),
      currentMonthExpenses: currentMonthAmount,
      effectiveMonthlyExpenses: Number(baseline?.monthlyExpenses || 0) + recordedNormalized,
      previousMonthExpenses: Number(prevMonth._sum.amount || 0),
      averageExpense: Number(stats._avg.amount || 0),
      highestExpense: Number(stats._max.amount || 0),
      lowestExpense: Number(stats._min.amount || 0),
    };
  }

  /**
   * Groups expenses by category using normalized monthly-equivalent values
   * (WEEKLY * 52/12, MONTHLY * 1, QUARTERLY / 3, YEARLY / 12, ONE_TIME * 1).
   */
  async getExpensesByCategory(companyId) {
    const expenses = (await prisma.expense.findMany({
      where: { companyId },
      select: { category: true, amount: true, recurrence: true }
    })) || [];

    const categoryMap = {};
    let totalNormalized = 0;

    expenses.forEach(exp => {
      const category = exp.category || 'OTHER';
      const normalized = this._normaliseMonthlyExpense(Number(exp.amount || 0), exp.recurrence);

      if (!categoryMap[category]) {
        categoryMap[category] = {
          category,
          expenseCount: 0,
          monthlyTotal: 0,
        };
      }
      categoryMap[category].expenseCount += 1;
      categoryMap[category].monthlyTotal += normalized;
      totalNormalized += normalized;
    });

    return Object.values(categoryMap)
      .map(entry => {
        const rounded = Math.round(entry.monthlyTotal * 100) / 100;
        return {
          category: entry.category,
          expenseCount: entry.expenseCount,
          monthlyTotal: rounded,
          total: rounded,
          sharePercent: totalNormalized > 0
            ? Math.round((entry.monthlyTotal / totalNormalized) * 10000) / 100
            : 0,
        };
      })
      .sort((a, b) => b.monthlyTotal - a.monthlyTotal);
  }

  async getExpensesByType(companyId) {
    const grouped = await prisma.expense.groupBy({
      by: ['recurrence'],
      where: { companyId },
      _sum: { amount: true }
    });
    return grouped.map(g => ({ type: g.recurrence, total: Number(g._sum.amount || 0) }));
  }

  // ==========================================
  // FUNDING ANALYTICS
  // ==========================================

  async getFundingStats(companyId) {
    const [stats, latest] = await Promise.all([
      prisma.fundingRound.aggregate({
        where: { companyId },
        _sum: { amountRaised: true, equityPercent: true },
        _avg: { amountRaised: true },
        _max: { amountRaised: true }
      }),
      prisma.fundingRound.findFirst({
        where: { companyId },
        orderBy: { closedAt: 'desc' }
      }),
    ]);

    return {
      totalFundingRaised: Number(stats._sum.amountRaised || 0),
      averageRoundSize: Number(stats._avg.amountRaised || 0),
      highestRound: Number(stats._max.amountRaised || 0),
      totalEquityDiluted: Number(stats._sum.equityPercent || 0),
      currentValuation: latest ? Number(latest.postMoneyVal || 0) : 0,
      latestFunding: latest ? Number(latest.amountRaised) : 0
    };
  }

  async getFundingByInvestor(companyId) {
    const grouped = await prisma.fundingRound.groupBy({
      by: ['investorId'],
      where: { companyId },
      _sum: { amountRaised: true }
    });
    
    // We need investor names, so we can fetch them
    const investorIds = grouped.map(g => g.investorId);
    const investors = await prisma.investor.findMany({ where: { id: { in: investorIds } } });
    const invMap = {};
    investors.forEach(inv => invMap[inv.id] = inv.name);

    return grouped.map(g => ({
      investor: invMap[g.investorId] || 'Unknown',
      total: Number(g._sum.amountRaised || 0)
    }));
  }

  // ==========================================
  // RUNWAY ENGINE
  // ==========================================

  /**
   * Calculates the net monthly burn rate.
   * Formula: Math.max(0, (baseline.monthlyPayroll + activeEmployeesMonthlyPayroll) + (baseline.monthlyExpenses + normalizedRecurringExpenses) - baseline.monthlyRevenue)
   */
  async getMonthlyBurnRate(companyId) {
    const [payroll, baseline, recordedExpenses] = await Promise.all([
      this.getMonthlyPayroll(companyId),
      this.getFinancialBaseline(companyId),
      this._getNormalizedRecordedMonthlyExpenses(companyId),
    ]);

    const monthlyExpenses = Number(baseline?.monthlyExpenses || 0) + recordedExpenses;
    const monthlyRevenue = Number(baseline?.monthlyRevenue || 0);
    return Math.max(0, payroll + monthlyExpenses - monthlyRevenue);
  }

  /**
   * Calculates Cash Remaining
   * Formula: baseline.calculatedAvailableCash + Total Funding - Total Recorded Expenses
   */
  async getCurrentCash(companyId) {
    const [funding, expenses, baseline] = await Promise.all([
      prisma.fundingRound.aggregate({ where: { companyId }, _sum: { amountRaised: true } }),
      prisma.expense.aggregate({ where: { companyId }, _sum: { amount: true } }),
      this.getFinancialBaseline(companyId),
    ]);
    const baselineCash = Number(baseline?.calculatedAvailableCash ?? baseline?.currentCash ?? 0);

    return baselineCash + Number(funding._sum.amountRaised || 0) - Number(expenses._sum.amount || 0);
  }

  /**
   * Calculates remaining runway in months
   */
  async getRunwayMonths(companyId) {
    const [cash, burnRate] = await Promise.all([
      this.getCurrentCash(companyId),
      this.getMonthlyBurnRate(companyId),
    ]);

    if (burnRate <= 0) return Infinity;
    return cash <= 0 ? 0 : cash / burnRate;
  }

  // ==========================================
  // SEARCH, FILTER, AND PAGINATION
  // ==========================================
  
  async searchEmployees(companyId, queryOptions) {
    const { buildPrismaQuery } = await import('../utils/queryBuilder.js');
    const query = buildPrismaQuery(queryOptions);
    query.where.companyId = companyId;
    return await prisma.employee.findMany(query);
  }

  async searchExpenses(companyId, queryOptions) {
    const { buildPrismaQuery } = await import('../utils/queryBuilder.js');
    const query = buildPrismaQuery(queryOptions);
    query.where.companyId = companyId;
    return await prisma.expense.findMany(query);
  }

  async searchFunding(companyId, queryOptions) {
    const { buildPrismaQuery } = await import('../utils/queryBuilder.js');
    const query = buildPrismaQuery(queryOptions);
    query.where.companyId = companyId;
    return await prisma.fundingRound.findMany(query);
  }

  async searchInvestors(companyId, queryOptions) {
    const { buildPrismaQuery } = await import('../utils/queryBuilder.js');
    const query = buildPrismaQuery(queryOptions);
    query.where.companyId = companyId;
    return await prisma.investor.findMany(query);
  }

  async searchTreasury(companyId, queryOptions) {
    const { buildPrismaQuery } = await import('../utils/queryBuilder.js');
    const query = buildPrismaQuery(queryOptions);
    query.where.companyId = companyId;
    return await prisma.treasuryInvestment.findMany(query);
  }

  async searchScenarios(companyId, queryOptions) {
    const { buildPrismaQuery } = await import('../utils/queryBuilder.js');
    const query = buildPrismaQuery(queryOptions);
    query.where.companyId = companyId;
    return await prisma.scenario.findMany(query);
  }

  // ==========================================
  // HISTORICAL BURN TREND
  // ==========================================

  /**
   * Normalises a single expense record to its monthly-equivalent amount,
   * based on the expense's recurrence type.
   *
   * ONE_TIME  → full amount in the month it occurred
   * WEEKLY    → amount × 52 / 12
   * MONTHLY   → amount × 1
   * QUARTERLY → amount / 3
   * YEARLY    → amount / 12
   *
   * @param {number} amount   The raw expense amount.
   * @param {string} recurrence  The ExpenseRecurrence enum value.
   * @returns {number}
   */
  _normaliseMonthlyExpense(amount, recurrence) {
    switch (recurrence) {
      case 'WEEKLY':    return amount * (52 / 12);
      case 'MONTHLY':   return amount;
      case 'QUARTERLY': return amount / 3;
      case 'YEARLY':    return amount / 12;
      case 'ONE_TIME':
      default:          return amount;
    }
  }

  /**
   * Generates an array of the last `months` calendar months (inclusive of the
   * current month), each represented as { label, start, end }.
   *
   * @param {number} months  Number of months to generate (default 6).
   * @returns {{ label: string, start: Date, end: Date }[]}
   */
  _generateMonthWindows(months = 6) {
    const windows = [];
    const now = new Date();
    for (let i = months - 1; i >= 0; i--) {
      const year  = now.getMonth() - i < 0
        ? now.getFullYear() - 1
        : now.getFullYear();
      const month = ((now.getMonth() - i) % 12 + 12) % 12; // 0-indexed
      const start = new Date(year, month, 1, 0, 0, 0, 0);
      const end   = new Date(year, month + 1, 0, 23, 59, 59, 999); // last day of month
      const label = `${year}-${String(month + 1).padStart(2, '0')}`;
      windows.push({ label, start, end });
    }
    return windows;
  }

  /**
   * Returns real historical burn-rate data broken down by month.
   *
   * For each calendar month the method calculates:
   *   - expenseBurn  : sum of normalised monthly-equivalent expense amounts
   *   - payrollBurn  : sum of (annualSalary / 12) for employees active in that month
   *   - totalBurn    : expenseBurn + payrollBurn
   *
   * Months with no activity return zeros rather than fabricated values.
   *
   * @param {string} companyId  The company whose data to aggregate.
   * @param {number} months     How many months back to look (default 6).
   * @returns {Promise<{ month: string, expenseBurn: number, payrollBurn: number, totalBurn: number }[]>}
   */
  async getBurnTrend(companyId, months = 6) {
    const windows = this._generateMonthWindows(months);

    const results = await Promise.all(windows.map(async ({ label, start, end }) => {
      // ── Expenses in this month ──────────────────────────────────────────
      const expenses = await prisma.expense.findMany({
        where: {
          companyId,
          expenseDate: { gte: start, lte: end }
        },
        select: { amount: true, recurrence: true }
      });

      const expenseBurn = expenses.reduce((sum, exp) => {
        return sum + this._normaliseMonthlyExpense(Number(exp.amount), exp.recurrence);
      }, 0);

      // ── Active payroll in this month ────────────────────────────────────
      // An employee is "active" in month M when:
      //   joinedAt  ≤ end   AND  (exitedAt IS NULL  OR  exitedAt >= start)
      const activeEmployees = await prisma.employee.findMany({
        where: {
          companyId,
          joinedAt:  { lte: end },
          OR: [
            { exitedAt: null },
            { exitedAt: { gte: start } }
          ]
        },
        select: { annualSalary: true }
      });

      const payrollBurn = activeEmployees.reduce((sum, emp) => {
        return sum + Number(emp.annualSalary) / 12;
      }, 0);

      return {
        month:       label,
        expenseBurn: Math.round(expenseBurn * 100) / 100,
        payrollBurn: Math.round(payrollBurn * 100) / 100,
        totalBurn:   Math.round((expenseBurn + payrollBurn) * 100) / 100
      };
    }));

    return results;
  }
}
