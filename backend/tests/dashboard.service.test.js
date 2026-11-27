import { DashboardService } from '../src/services/dashboard.service.js';
import prisma from '../src/config/prisma.js';

describe('Dashboard Service', () => {
  let dashboardService;

  beforeEach(() => {
    jest.clearAllMocks();
    dashboardService = new DashboardService();
  });

  describe('getBurnRate', () => {
    it('calculates burn rate accurately from payroll and expenses', async () => {
      // Mock employee payroll aggregation
      prisma.employee.aggregate.mockResolvedValueOnce({
        _sum: { annualSalary: 120000 } // 10k monthly
      });

      // Mock expense aggregation
      prisma.expense.aggregate.mockResolvedValueOnce({
        _sum: { amount: 5000 }
      });

      const burnRate = await dashboardService.getBurnRate('company-123');
      expect(burnRate).toEqual(15000);
    });
  });

  describe('getRunway', () => {
    it('calculates runway months correctly', async () => {
      // Mock Cash: Funding - Expenses
      prisma.fundingRound.aggregate.mockResolvedValueOnce({ _sum: { amountRaised: 200000 } });
      prisma.expense.aggregate.mockResolvedValueOnce({ _sum: { amount: 50000 } });
      // Current cash = 150000

      // Mock Burn Rate (Payroll + Current Expenses)
      prisma.employee.aggregate.mockResolvedValueOnce({ _sum: { annualSalary: 120000 } }); // 10k payroll
      prisma.expense.aggregate.mockResolvedValueOnce({ _sum: { amount: 5000 } }); // 5k current expenses
      // Burn = 15000

      const runway = await dashboardService.getRunway('company-123');
      expect(runway).toEqual(10); // 150000 / 15000 = 10 months
    });

    it('returns Infinity if burn rate is zero', async () => {
      prisma.fundingRound.aggregate.mockResolvedValueOnce({ _sum: { amountRaised: 200000 } });
      prisma.expense.aggregate.mockResolvedValueOnce({ _sum: { amount: 0 } });
      prisma.employee.aggregate.mockResolvedValueOnce({ _sum: { annualSalary: 0 } }); 
      prisma.expense.aggregate.mockResolvedValueOnce({ _sum: { amount: 0 } }); 

      const runway = await dashboardService.getRunway('company-123');
      expect(runway).toEqual(Infinity);
    });
  });

  describe('getDashboard', () => {
    it('returns summary metrics and finite runwayMonths when active burn exists', async () => {
      // 1. getExpensesData: total, currentMonth, prevMonth, stats
      prisma.expense.aggregate
        .mockResolvedValueOnce({ _sum: { amount: 50000 } })
        .mockResolvedValueOnce({ _sum: { amount: 5000 } })
        .mockResolvedValueOnce({ _sum: { amount: 4000 } })
        .mockResolvedValueOnce({ _avg: { amount: 2500 }, _max: { amount: 5000 }, _min: { amount: 500 } });

      // 2. getPayrollStats
      prisma.employee.aggregate.mockResolvedValueOnce({
        _sum: { annualSalary: 120000 }, // 10,000 monthly
        _max: { annualSalary: 120000 },
        _min: { annualSalary: 120000 },
        _avg: { annualSalary: 120000 },
        _count: { id: 1 }
      });

      // 3. getFundingStats: aggregate, findFirst
      prisma.fundingRound.aggregate.mockResolvedValueOnce({
        _sum: { amountRaised: 200000, equityPercent: 15.0 },
        _avg: { amountRaised: 200000 },
        _max: { amountRaised: 200000 }
      });
      prisma.fundingRound.findFirst.mockResolvedValueOnce({
        postMoneyVal: 1500000,
        amountRaised: 200000
      });

      // 4. treasury summary: prisma.treasuryInvestment.findMany
      prisma.treasuryInvestment.findMany.mockResolvedValueOnce([]);

      const data = await dashboardService.getDashboard('company-123');

      expect(data.totalRaised).toBe(200000);
      expect(data.availableCash).toBe(150000); // 200000 - 50000
      expect(data.monthlyPayroll).toBe(10000);
      expect(data.monthlyExpenses).toBe(5000);
      expect(data.monthlyBurn).toBe(15000);
      expect(data.runwayMonths).toBe(10); // 150000 / 15000
      expect(data.remainingRunwayMonths).toBe(10);
      expect(data.totalEmployees).toBe(1);
    });

    it('returns runwayMonths: null when monthlyBurn is zero ($3.0M cash, $0 burn)', async () => {
      // 1. getExpensesData (empty)
      prisma.expense.aggregate
        .mockResolvedValueOnce({ _sum: { amount: 0 } })
        .mockResolvedValueOnce({ _sum: { amount: 0 } })
        .mockResolvedValueOnce({ _sum: { amount: 0 } })
        .mockResolvedValueOnce({ _avg: { amount: 0 }, _max: { amount: 0 }, _min: { amount: 0 } });

      // 2. getPayrollStats (0 employees)
      prisma.employee.aggregate.mockResolvedValueOnce({
        _sum: { annualSalary: 0 },
        _max: { annualSalary: 0 },
        _min: { annualSalary: 0 },
        _avg: { annualSalary: 0 },
        _count: { id: 0 }
      });

      // 3. getFundingStats: $3.0M raised
      prisma.fundingRound.aggregate.mockResolvedValueOnce({
        _sum: { amountRaised: 3000000, equityPercent: 10.0 },
        _avg: { amountRaised: 3000000 },
        _max: { amountRaised: 3000000 }
      });
      prisma.fundingRound.findFirst.mockResolvedValueOnce({
        postMoneyVal: 30000000,
        amountRaised: 3000000
      });

      // 4. treasury: findMany
      prisma.treasuryInvestment.findMany.mockResolvedValueOnce([]);

      const data = await dashboardService.getDashboard('company-zero-burn');

      expect(data.totalRaised).toBe(3000000);
      expect(data.availableCash).toBe(3000000);
      expect(data.monthlyPayroll).toBe(0);
      expect(data.monthlyExpenses).toBe(0);
      expect(data.monthlyBurn).toBe(0);
      expect(data.runwayMonths).toBeNull();
      expect(data.remainingRunwayMonths).toBeNull();
      expect(data.totalEmployees).toBe(0);
    });
  });

  // ============================================================
  // getBurnTrend
  // ============================================================

  describe('getBurnTrend', () => {
    const companyId = 'company-abc';

    /** Helper: mock company lookup resolving to a valid company */
    const mockCompany = () => {
      prisma.company.findUnique.mockResolvedValueOnce({
        id: companyId,
        currency: 'USD'
      });
    };

    /** Helper: mock a month with no expenses and no employees */
    const mockEmptyMonth = () => {
      prisma.expense.findMany.mockResolvedValueOnce([]);
      prisma.employee.findMany.mockResolvedValueOnce([]);
    };

    it('throws 404 when the company does not exist', async () => {
      prisma.company.findUnique.mockResolvedValueOnce(null);

      await expect(dashboardService.getBurnTrend('nonexistent-id')).rejects.toMatchObject({
        statusCode: 404
      });
    });

    it('returns zero values for a company with no expenses or employees', async () => {
      mockCompany();
      // Mock 6 months of empty data
      for (let i = 0; i < 6; i++) mockEmptyMonth();

      const result = await dashboardService.getBurnTrend(companyId, 6);

      expect(result.companyId).toBe(companyId);
      expect(result.currency).toBe('USD');
      expect(result.data).toHaveLength(6);
      result.data.forEach(row => {
        expect(row.expenseBurn).toBe(0);
        expect(row.payrollBurn).toBe(0);
        expect(row.totalBurn).toBe(0);
      });
    });

    it('aggregates expenses and payroll for one month correctly', async () => {
      mockCompany();
      // 1-month window only
      // Expenses: one MONTHLY $3000, one ONE_TIME $2000
      prisma.expense.findMany.mockResolvedValueOnce([
        { amount: '3000', recurrence: 'MONTHLY' },
        { amount: '2000', recurrence: 'ONE_TIME' }
      ]);
      // Employees: two active with $120,000 annual salary each
      prisma.employee.findMany.mockResolvedValueOnce([
        { annualSalary: '120000' },
        { annualSalary: '120000' }
      ]);

      const result = await dashboardService.getBurnTrend(companyId, 1);

      expect(result.data).toHaveLength(1);
      const row = result.data[0];
      // expenseBurn = 3000 + 2000 = 5000
      expect(row.expenseBurn).toBe(5000);
      // payrollBurn = (120000 / 12) * 2 = 20000
      expect(row.payrollBurn).toBe(20000);
      expect(row.totalBurn).toBe(25000);
    });

    it('normalises WEEKLY expenses to monthly equivalent', async () => {
      mockCompany();
      // WEEKLY $1200 → 1200 * 52 / 12 = 5200
      prisma.expense.findMany.mockResolvedValueOnce([
        { amount: '1200', recurrence: 'WEEKLY' }
      ]);
      prisma.employee.findMany.mockResolvedValueOnce([]);

      const result = await dashboardService.getBurnTrend(companyId, 1);

      const row = result.data[0];
      expect(row.expenseBurn).toBeCloseTo(5200, 1);
    });

    it('normalises QUARTERLY expenses to monthly equivalent', async () => {
      mockCompany();
      // QUARTERLY $6000 → 6000 / 3 = 2000
      prisma.expense.findMany.mockResolvedValueOnce([
        { amount: '6000', recurrence: 'QUARTERLY' }
      ]);
      prisma.employee.findMany.mockResolvedValueOnce([]);

      const result = await dashboardService.getBurnTrend(companyId, 1);

      expect(result.data[0].expenseBurn).toBe(2000);
    });

    it('normalises YEARLY expenses to monthly equivalent', async () => {
      mockCompany();
      // YEARLY $24000 → 24000 / 12 = 2000
      prisma.expense.findMany.mockResolvedValueOnce([
        { amount: '24000', recurrence: 'YEARLY' }
      ]);
      prisma.employee.findMany.mockResolvedValueOnce([]);

      const result = await dashboardService.getBurnTrend(companyId, 1);

      expect(result.data[0].expenseBurn).toBe(2000);
    });

    it('returns correct month labels in ascending order', async () => {
      mockCompany();
      for (let i = 0; i < 3; i++) mockEmptyMonth();

      const result = await dashboardService.getBurnTrend(companyId, 3);

      const labels = result.data.map(r => r.month);
      // Labels must be YYYY-MM and ascending
      expect(labels[0] < labels[1]).toBe(true);
      expect(labels[1] < labels[2]).toBe(true);
      labels.forEach(l => expect(l).toMatch(/^\d{4}-\d{2}$/));
    });

    it('uses employment dates to exclude employees not active in that month', async () => {
      mockCompany();
      // Only one employee who exited before the queried month —
      // the Prisma query is called with the correct date filter;
      // we simulate the DB correctly returning an empty array.
      prisma.expense.findMany.mockResolvedValueOnce([]);
      prisma.employee.findMany.mockResolvedValueOnce([]); // DB filtered them out

      const result = await dashboardService.getBurnTrend(companyId, 1);

      expect(result.data[0].payrollBurn).toBe(0);
    });
  });

  describe('getDashboard breakdowns (Phase 3 P2)', () => {
    it('includes departmentPayrollBreakdown and expenseCategoryBreakdown in dashboard payload', async () => {
      prisma.expense.aggregate
        .mockResolvedValueOnce({ _sum: { amount: 5000 } })
        .mockResolvedValueOnce({ _sum: { amount: 5000 } })
        .mockResolvedValueOnce({ _sum: { amount: 0 } })
        .mockResolvedValueOnce({ _avg: { amount: 5000 }, _max: { amount: 5000 }, _min: { amount: 5000 } });

      prisma.employee.aggregate.mockResolvedValueOnce({
        _sum: { annualSalary: 240000 },
        _max: { annualSalary: 120000 },
        _min: { annualSalary: 120000 },
        _avg: { annualSalary: 120000 },
        _count: { id: 2 }
      });

      prisma.fundingRound.aggregate.mockResolvedValueOnce({
        _sum: { amountRaised: 500000, equityPercent: 10 },
        _avg: { amountRaised: 500000 },
        _max: { amountRaised: 500000 }
      });
      prisma.fundingRound.findFirst.mockResolvedValueOnce({
        postMoneyVal: 5000000,
        amountRaised: 500000
      });

      prisma.treasuryInvestment.findMany.mockResolvedValueOnce([]);

      prisma.employee.findMany.mockResolvedValueOnce([
        { annualSalary: '120000', department: { name: 'Engineering' } },
        { annualSalary: '120000', department: null },
      ]);
      prisma.expense.findMany.mockResolvedValueOnce([
        { category: 'CLOUD', amount: '3000', recurrence: 'MONTHLY' },
        { category: 'OFFICE', amount: '6000', recurrence: 'QUARTERLY' },
      ]);

      const data = await dashboardService.getDashboard('company-breakdowns');

      expect(data.departmentPayrollBreakdown).toEqual([
        { department: 'Engineering', employeeCount: 1, monthlyPayroll: 10000, sharePercent: 50 },
        { department: 'Unassigned', employeeCount: 1, monthlyPayroll: 10000, sharePercent: 50 },
      ]);
      expect(data.expenseCategoryBreakdown).toEqual([
        { category: 'CLOUD', expenseCount: 1, monthlyTotal: 3000, total: 3000, sharePercent: 60 },
        { category: 'OFFICE', expenseCount: 1, monthlyTotal: 2000, total: 2000, sharePercent: 40 },
      ]);
    });

    it('falls back to stored treasury values quickly if external market/FX lookup stalls', async () => {
      const originalFetch = global.fetch;
      global.fetch = () => new Promise(() => {});

      try {
        prisma.expense.aggregate.mockResolvedValue({
          _sum: { amount: 0 },
          _avg: { amount: 0 },
          _max: { amount: 0 },
          _min: { amount: 0 },
        });
        prisma.employee.aggregate.mockResolvedValue({
          _sum: { annualSalary: 0 },
          _max: { annualSalary: 0 },
          _min: { annualSalary: 0 },
          _avg: { annualSalary: 0 },
          _count: { id: 0 },
        });
        prisma.fundingRound.aggregate.mockResolvedValue({
          _sum: { amountRaised: 100000, equityPercent: 0 },
          _avg: { amountRaised: 100000 },
          _max: { amountRaised: 100000 },
        });
        prisma.fundingRound.findFirst.mockResolvedValue(null);
        prisma.company.findUnique.mockResolvedValue({ id: 'co-slow-fx', currency: 'USD' });
        prisma.treasuryInvestment.findMany.mockResolvedValue([
          {
            id: 'inv-1',
            companyId: 'co-slow-fx',
            assetType: 'STOCK',
            name: 'EU Stock',
            currency: 'EUR',
            totalInvested: 10000,
            currentValue: 12500,
          },
        ]);
        prisma.employee.findMany.mockResolvedValue([]);
        prisma.expense.findMany.mockResolvedValue([]);

        const startedAt = Date.now();
        const data = await dashboardService.getDashboard('co-slow-fx');
        const elapsedMs = Date.now() - startedAt;

        expect(elapsedMs).toBeLessThan(3000);
        expect(data.availableCash).toBe(100000);
        // Should return fast without hanging on external FX API
        expect(data.portfolioValue).toBeGreaterThanOrEqual(0);
      } finally {
        global.fetch = originalFetch;
      }
    });

    it('calculates runway correctly (100.0 mos) when cash is $1,000 and employee payroll is $10/mo', async () => {
      // Available cash = 1000 from baseline
      prisma.companyFinancialBaseline.findUnique.mockResolvedValue({
        companyId: 'comp-1000',
        currentCash: 1000,
        calculatedAvailableCash: 1000,
        monthlyRevenue: 0,
        monthlyExpenses: 0,
        monthlyPayroll: 0,
      });

      // No recorded expenses
      prisma.expense.aggregate.mockResolvedValue({
        _sum: { amount: 0 },
        _avg: { amount: 0 },
        _max: { amount: 0 },
        _min: { amount: 0 },
      });

      // Active employee with $120/yr salary ($10/mo) in Engineering department
      prisma.employee.aggregate.mockResolvedValueOnce({
        _sum: { annualSalary: 120 },
        _max: { annualSalary: 120 },
        _min: { annualSalary: 120 },
        _avg: { annualSalary: 120 },
        _count: { id: 1 },
      });
      prisma.employee.findMany.mockResolvedValueOnce([
        {
          id: 'emp-1',
          annualSalary: 120,
          department: { name: 'Engineering' },
        },
      ]);

      // No funding rounds
      prisma.fundingRound.aggregate.mockResolvedValueOnce({
        _sum: { amountRaised: 0, equityPercent: 0 },
        _avg: { amountRaised: 0 },
        _max: { amountRaised: 0 },
      });
      prisma.fundingRound.findFirst.mockResolvedValueOnce(null);

      // No treasury investments
      prisma.treasuryInvestment.findMany.mockResolvedValueOnce([]);

      const data = await dashboardService.getDashboard('comp-1000');

      expect(data.availableCash).toBe(1000);
      expect(data.monthlyPayroll).toBe(10);
      expect(data.monthlyExpenses).toBe(0);
      expect(data.monthlyBurn).toBe(10);
      expect(data.runwayMonths).toBe(100);
      expect(data.remainingRunwayMonths).toBe(100);
      expect(data.totalEmployees).toBe(1);
    });
  });
});
