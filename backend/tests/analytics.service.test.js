import { AnalyticsService } from '../src/services/analytics.service.js';
import prisma from '../src/config/prisma.js';

describe('AnalyticsService — Department Payroll & Expense Category Breakdowns', () => {
  let analyticsService;
  const companyId = 'comp-analytics-1';

  beforeEach(() => {
    jest.clearAllMocks();
    analyticsService = new AnalyticsService();
  });

  describe('getPayrollByDepartment', () => {
    it('groups active employees by department, normalizes annualSalary/12, and maps null/blank departments to Unassigned', async () => {
      prisma.employee.findMany.mockResolvedValueOnce([
        { annualSalary: '180000', department: { name: 'Engineering' } }, // 15,000/mo
        { annualSalary: '120000', department: { name: 'Engineering' } }, // 10,000/mo
        { annualSalary: '120000', department: { name: 'Product' } },     // 10,000/mo
        { annualSalary: '60000', department: null },                     // 5,000/mo -> Unassigned
      ]);

      const breakdown = await analyticsService.getPayrollByDepartment(companyId);

      expect(prisma.employee.findMany).toHaveBeenCalledWith({
        where: { companyId, status: 'ACTIVE' },
        include: { department: true },
      });

      // Total monthly = 15k + 10k + 10k + 5k = 40,000
      expect(breakdown).toEqual([
        {
          department: 'Engineering',
          employeeCount: 2,
          monthlyPayroll: 25000,
          sharePercent: 62.5,
        },
        {
          department: 'Product',
          employeeCount: 1,
          monthlyPayroll: 10000,
          sharePercent: 25,
        },
        {
          department: 'Unassigned',
          employeeCount: 1,
          monthlyPayroll: 5000,
          sharePercent: 12.5,
        },
      ]);
    });

    it('returns empty array when company has no active employees', async () => {
      prisma.employee.findMany.mockResolvedValueOnce([]);
      const breakdown = await analyticsService.getPayrollByDepartment(companyId);
      expect(breakdown).toEqual([]);
    });
  });

  describe('getExpensesByCategory', () => {
    it('normalizes WEEKLY, MONTHLY, QUARTERLY, YEARLY, and ONE_TIME expenses and calculates share percentages', async () => {
      prisma.expense.findMany.mockResolvedValueOnce([
        { category: 'CLOUD', amount: '1200', recurrence: 'WEEKLY' },     // 1200 * 52 / 12 = 5200
        { category: 'OFFICE', amount: '6000', recurrence: 'QUARTERLY' }, // 6000 / 3 = 2000
        { category: 'SOFTWARE', amount: '12000', recurrence: 'YEARLY' }, // 12000 / 12 = 1000
        { category: 'SOFTWARE', amount: '800', recurrence: 'MONTHLY' },  // 800 * 1 = 800 (total SOFTWARE = 1800)
        { category: 'LEGAL', amount: '1000', recurrence: 'ONE_TIME' },   // 1000 * 1 = 1000
      ]);
      // Total normalized monthly = 5200 + 2000 + 1800 + 1000 = 10,000

      const breakdown = await analyticsService.getExpensesByCategory(companyId);

      expect(breakdown).toEqual([
        {
          category: 'CLOUD',
          expenseCount: 1,
          monthlyTotal: 5200,
          total: 5200,
          sharePercent: 52,
        },
        {
          category: 'OFFICE',
          expenseCount: 1,
          monthlyTotal: 2000,
          total: 2000,
          sharePercent: 20,
        },
        {
          category: 'SOFTWARE',
          expenseCount: 2,
          monthlyTotal: 1800,
          total: 1800,
          sharePercent: 18,
        },
        {
          category: 'LEGAL',
          expenseCount: 1,
          monthlyTotal: 1000,
          total: 1000,
          sharePercent: 10,
        },
      ]);
    });

    it('returns empty array when company has no expenses', async () => {
      prisma.expense.findMany.mockResolvedValueOnce([]);
      const breakdown = await analyticsService.getExpensesByCategory(companyId);
      expect(breakdown).toEqual([]);
    });
  });
});
