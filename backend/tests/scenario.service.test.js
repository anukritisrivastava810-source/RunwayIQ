import { ScenarioService } from '../src/services/scenario.service.js';
import prisma from '../src/config/prisma.js';

describe('ScenarioService — Persistence & Simulation Unit Tests', () => {
  const scenarioService = new ScenarioService();
  const companyId = 'a0000000-0000-0000-0000-000000000001';
  const scenarioId = 'c0000000-0000-0000-0000-000000000001';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Scenario CRUD', () => {
    it('createScenario clamps runway metrics to DECIMAL(5,2) bounds and preserves null simulatedRunway', async () => {
      prisma.scenario.create.mockImplementationOnce(async ({ data }) => ({
        id: scenarioId,
        ...data,
      }));

      const created = await scenarioService.createScenario({
        companyId,
        name: 'Aggressive Hiring',
        baseCash: 3000000,
        baseMonthlyBurn: 1000,
        baseMonthlyRevenue: 0,
        baseRunwayMonths: 3000,
        additionalBurn: 5000,
        additionalRevenue: 0,
        additionalCash: 0,
        simulatedRunway: null,
        currency: 'USD',
      });

      expect(prisma.scenario.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          companyId,
          name: 'Aggressive Hiring',
          baseRunwayMonths: 999.99,
          simulatedRunway: null,
        }),
      });
      expect(created.id).toBe(scenarioId);
    });

    it('getByCompany returns scenarios for company and throws 404 for nonexistent company', async () => {
      prisma.company.findUnique.mockResolvedValueOnce(null);
      await expect(scenarioService.getByCompany(companyId)).rejects.toMatchObject({
        statusCode: 404,
      });

      prisma.company.findUnique.mockResolvedValueOnce({ id: companyId, name: 'Acme' });
      prisma.scenario.findMany.mockResolvedValueOnce([{ id: scenarioId, companyId, name: 'Test' }]);
      const list = await scenarioService.getByCompany(companyId);
      expect(list).toHaveLength(1);
    });

    it('updateScenario strips id and companyId and clamps runway safely', async () => {
      prisma.scenario.update.mockImplementationOnce(async ({ where, data }) => ({
        id: where.id,
        companyId,
        ...data,
      }));

      const updated = await scenarioService.updateScenario(scenarioId, {
        id: 'other-id',
        companyId: 'other-company',
        name: 'Updated Name',
        baseRunwayMonths: Infinity,
        simulatedRunway: 1200,
      });

      const callArg = prisma.scenario.update.mock.calls[0][0];
      expect(callArg.where).toEqual({ id: scenarioId });
      expect(callArg.data.id).toBeUndefined();
      expect(callArg.data.companyId).toBeUndefined();
      expect(callArg.data.baseRunwayMonths).toBe(0);
      expect(callArg.data.simulatedRunway).toBe(999.99);
      expect(updated.name).toBe('Updated Name');
    });

    it('deleteScenario removes scenario by id', async () => {
      prisma.scenario.delete.mockResolvedValueOnce({ id: scenarioId });
      await scenarioService.deleteScenario(scenarioId);
      expect(prisma.scenario.delete).toHaveBeenCalledWith({ where: { id: scenarioId } });
    });
  });

  describe('simulateScenario zero/negative burn safety', () => {
    it('returns null (never Infinity or NaN) when simulated burn <= 0 and cash > 0', async () => {
      prisma.company.findUnique.mockResolvedValueOnce({ id: companyId, currency: 'USD' });
      prisma.fundingRound.aggregate.mockResolvedValueOnce({ _sum: { amountRaised: 500000 } });
      prisma.expense.aggregate
        .mockResolvedValueOnce({ _sum: { amount: 100000 } })
        .mockResolvedValueOnce({ _sum: { amount: 10000 } });
      prisma.employee.aggregate.mockResolvedValueOnce({ _sum: { annualSalary: 120000 } });

      // baseCash = 400k, baseBurn = 20k -> additionalRevenue = 20k => simulatedBurn = 0
      const result = await scenarioService.simulateScenario(companyId, {
        additionalBurn: 0,
        additionalRevenue: 20000,
        additionalCash: 0,
      });

      expect(result.baseline.cash).toBe(400000);
      expect(result.baseline.burn).toBe(20000);
      expect(result.baseline.runway).toBe(20);
      expect(result.simulated.burn).toBe(0);
      expect(result.simulated.runway).toBeNull();
    });
  });
});
