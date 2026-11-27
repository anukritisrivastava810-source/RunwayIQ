import { jest } from '@jest/globals';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import prisma from '../src/config/prisma.js';
import { calculateFinancialBaselineMetrics } from '../src/services/company.service.js';
import { DashboardService } from '../src/services/dashboard.service.js';
import { ScenarioService } from '../src/services/scenario.service.js';
import { env } from '../src/config/env.js';

describe('Workspace Onboarding, Account Creation & CompanyFinancialBaseline', () => {
  const companyId = 'a0000000-0000-0000-0000-000000000777';
  const otherCompanyId = 'b0000000-0000-0000-0000-000000000888';
  const jwtSecret = process.env.JWT_SECRET || 'supersecret';
  let originalGeminiKey;
  let originalOpenAiKey;

  beforeEach(() => {
    jest.clearAllMocks();
    originalGeminiKey = env.geminiApiKey;
    originalOpenAiKey = env.openaiApiKey;
    env.geminiApiKey = null;
    env.openaiApiKey = null;
  });

  afterEach(() => {
    env.geminiApiKey = originalGeminiKey;
    env.openaiApiKey = originalOpenAiKey;
  });

  describe('calculateFinancialBaselineMetrics', () => {
    it('calculates availableCash, net burn, gross burn, and finite runway accurately', () => {
      const metrics = calculateFinancialBaselineMetrics({
        currentCash: 1000,
        monthlyRevenue: 200,
        monthlyExpenses: 500,
        monthlyPayroll: 300,
      });

      expect(metrics).toEqual({
        currentCash: 1000,
        monthlyRevenue: 200,
        monthlyExpenses: 500,
        monthlyPayroll: 300,
        calculatedAvailableCash: 1000,
        grossMonthlyBurn: 800,
        calculatedMonthlyBurn: 600,
        calculatedRunwayMonths: 1.67,
      });
    });

    it('returns null runway when net monthly burn <= 0 and clamps extreme runway to 999.99', () => {
      const profitable = calculateFinancialBaselineMetrics({
        currentCash: 50000,
        monthlyRevenue: 15000,
        monthlyExpenses: 5000,
        monthlyPayroll: 5000,
      });
      expect(profitable.calculatedMonthlyBurn).toBe(0);
      expect(profitable.calculatedRunwayMonths).toBeNull();

      const clamped = calculateFinancialBaselineMetrics({
        currentCash: 1000000,
        monthlyRevenue: 0,
        monthlyExpenses: 1,
        monthlyPayroll: 0,
      });
      expect(clamped.calculatedRunwayMonths).toBe(999.99);
    });
  });

  describe('POST /api/v1/company/onboarding & Subsequent Login', () => {
    it('creates company, hashes password, persists baseline, returns JWT, and supports /auth/login', async () => {
      let persistedUser = null;

      prisma.company.findFirst.mockResolvedValueOnce(null);
      prisma.user.findUnique.mockImplementation(async ({ where }) => {
        if (persistedUser && where.email === persistedUser.email) {
          return persistedUser;
        }
        return null;
      });
      prisma.company.create.mockResolvedValueOnce({
        id: companyId,
        name: 'Acme Corp',
        industry: 'SaaS',
        stage: 'SEED',
        country: 'United States',
        currency: 'USD',
      });
      prisma.user.create.mockImplementationOnce(async ({ data }) => {
        persistedUser = {
          id: 'user-onboarding-1',
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        return persistedUser;
      });
      prisma.companyFinancialBaseline.upsert.mockImplementationOnce(async ({ create }) => ({
        id: 'baseline-1',
        ...create,
        createdAt: new Date(),
        updatedAt: new Date(),
      }));

      const res = await request(app)
        .post('/api/v1/company/onboarding')
        .send({
          company: {
            name: 'Acme Corp',
            industry: 'SaaS',
            stage: 'Seed',
            country: 'United States',
            currency: 'USD',
          },
          account: {
            email: 'Founder@Acme.io',
            password: 'securePassword123',
            name: 'Acme Corp',
          },
          financialSetup: {
            currentCash: 1000,
            monthlyRevenue: 200,
            monthlyExpenses: 500,
            monthlyPayroll: 300,
          },
        });

      expect(res.statusCode).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.company.id).toBe(companyId);
      expect(res.body.data.token).toBeDefined();
      expect(res.body.data.user.email).toBe('founder@acme.io');
      expect(res.body.data.user.firstName).toBe('Acme');
      expect(res.body.data.user.lastName).toBe('Corp');
      expect(res.body.data.user.passwordHash).toBeUndefined();

      expect(res.body.data.baseline).toMatchObject({
        companyId,
        currentCash: 1000,
        monthlyRevenue: 200,
        monthlyExpenses: 500,
        monthlyPayroll: 300,
        calculatedAvailableCash: 1000,
        grossMonthlyBurn: 800,
        calculatedMonthlyBurn: 600,
        calculatedRunwayMonths: 1.67,
      });

      const decoded = jwt.verify(res.body.data.token, jwtSecret);
      expect(decoded.companyId).toBe(companyId);
      expect(decoded.email).toBe('founder@acme.io');
      expect(await bcrypt.compare('securePassword123', persistedUser.passwordHash)).toBe(true);

      // Verify newly created account can log back in via POST /api/v1/auth/login
      const loginRes = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: 'founder@acme.io',
          password: 'securePassword123',
        });

      expect(loginRes.statusCode).toBe(200);
      expect(loginRes.body.data.token).toBeDefined();
      expect(loginRes.body.data.user.companyId).toBe(companyId);
    }, 15000);

    it('GET /api/v1/ai/insights succeeds with HTTP 200 using an onboarding JWT', async () => {
      const onboardingToken = jwt.sign(
        { id: 'user-onboarding-1', email: 'founder@acme.io', role: 'FOUNDER', companyId },
        jwtSecret,
        { expiresIn: '1h' },
      );

      prisma.companyFinancialBaseline.findUnique.mockResolvedValue({
        companyId,
        currentCash: '1000.00',
        monthlyRevenue: '200.00',
        monthlyExpenses: '500.00',
        monthlyPayroll: '300.00',
        calculatedAvailableCash: '1000.00',
        calculatedMonthlyBurn: '600.00',
        calculatedRunwayMonths: '1.67',
      });
      prisma.expense.aggregate.mockResolvedValue({
        _sum: { amount: 0 },
        _avg: { amount: 0 },
        _max: { amount: 0 },
        _min: { amount: 0 },
      });
      prisma.expense.groupBy.mockResolvedValue([]);
      prisma.expense.findMany.mockResolvedValue([]);
      prisma.employee.aggregate.mockResolvedValue({
        _sum: { annualSalary: 0 },
        _max: { annualSalary: 0 },
        _min: { annualSalary: 0 },
        _avg: { annualSalary: 0 },
        _count: { id: 0 },
      });
      prisma.employee.findMany.mockResolvedValue([]);
      prisma.fundingRound.aggregate.mockResolvedValue({
        _sum: { amountRaised: 0, equityPercent: 0 },
        _avg: { amountRaised: 0 },
        _max: { amountRaised: 0 },
      });
      prisma.fundingRound.findFirst.mockResolvedValue(null);
      prisma.treasuryInvestment.findMany.mockResolvedValue([]);

      const aiRes = await request(app)
        .get('/api/v1/ai/insights')
        .set('Authorization', `Bearer ${onboardingToken}`);

      expect(aiRes.statusCode).toBe(200);
      expect(aiRes.body.success).toBe(true);
      expect(aiRes.body.data.metricsSnapshot.availableCash).toBe(1000);
      expect(aiRes.body.data.metricsSnapshot.monthlyBurn).toBe(600);
    });

    it('rejects duplicate email with 409 and invalid credentials with 400', async () => {
      prisma.company.findFirst.mockResolvedValueOnce(null);
      prisma.user.findUnique.mockResolvedValueOnce({
        id: 'existing-u',
        email: 'taken@acme.io',
      });

      const dupRes = await request(app)
        .post('/api/v1/company/onboarding')
        .send({
          company: { name: 'Fresh Co' },
          account: { email: 'taken@acme.io', password: 'password123' },
          financialSetup: { currentCash: 1000 },
        });
      expect(dupRes.statusCode).toBe(409);
      expect(dupRes.body.message).toMatch(/already exists/i);

      const badEmailRes = await request(app)
        .post('/api/v1/company/onboarding')
        .send({
          company: { name: 'Bad Email Co' },
          account: { email: 'not-an-email', password: 'password123' },
        });
      expect(badEmailRes.statusCode).toBe(400);
      expect(badEmailRes.body.message).toMatch(/Invalid email/i);
    });
  });

  describe('DashboardService & ScenarioService with CompanyFinancialBaseline', () => {
    it('immediately reflects Financial Setup baseline on Dashboard and combines with subsequent CRUD records', async () => {
      const dashboardService = new DashboardService();
      const scenarioService = new ScenarioService();

      const baselineRecord = {
        companyId,
        currentCash: '1000.00',
        monthlyRevenue: '200.00',
        monthlyExpenses: '500.00',
        monthlyPayroll: '300.00',
        calculatedAvailableCash: '1000.00',
        calculatedMonthlyBurn: '600.00',
        calculatedRunwayMonths: '1.67',
      };

      // Case 1: Baseline only (right after onboarding)
      prisma.companyFinancialBaseline.findUnique.mockResolvedValue(baselineRecord);
      prisma.expense.aggregate.mockResolvedValue({
        _sum: { amount: 0 },
        _avg: { amount: 0 },
        _max: { amount: 0 },
        _min: { amount: 0 },
      });
      prisma.expense.groupBy.mockResolvedValue([]);
      prisma.expense.findMany.mockResolvedValue([]);
      prisma.employee.aggregate.mockResolvedValue({
        _sum: { annualSalary: 0 },
        _max: { annualSalary: 0 },
        _min: { annualSalary: 0 },
        _avg: { annualSalary: 0 },
        _count: { id: 0 },
      });
      prisma.employee.findMany.mockResolvedValue([]);
      prisma.fundingRound.aggregate.mockResolvedValue({
        _sum: { amountRaised: 0, equityPercent: 0 },
        _avg: { amountRaised: 0 },
        _max: { amountRaised: 0 },
      });
      prisma.fundingRound.findFirst.mockResolvedValue(null);
      prisma.treasuryInvestment.findMany.mockResolvedValue([]);

      const initialDashboard = await dashboardService.getDashboard(companyId);
      expect(initialDashboard.availableCash).toBe(1000);
      expect(initialDashboard.monthlyPayroll).toBe(300);
      expect(initialDashboard.monthlyExpenses).toBe(500);
      expect(initialDashboard.monthlyRevenue).toBe(200);
      expect(initialDashboard.grossMonthlyBurn).toBe(800);
      expect(initialDashboard.monthlyBurn).toBe(600);
      expect(initialDashboard.runwayMonths).toBe(1.67);

      // Case 2: Baseline + $5,000 funding + $1,200/yr recurring expense ($100/mo) + $120k/yr employee ($10k/mo)
      prisma.fundingRound.aggregate.mockResolvedValue({
        _sum: { amountRaised: 5000, equityPercent: 10 },
        _avg: { amountRaised: 5000 },
        _max: { amountRaised: 5000 },
      });
      prisma.expense.aggregate.mockImplementation(async ({ where }) => {
        if (where?.recurrence === 'ONE_TIME') {
          return { _sum: { amount: 0 } };
        }
        return {
          _sum: { amount: 1200 },
          _avg: { amount: 1200 },
          _max: { amount: 1200 },
          _min: { amount: 1200 },
        };
      });
      prisma.expense.groupBy.mockResolvedValue([
        { recurrence: 'YEARLY', _sum: { amount: 1200 } },
      ]);
      prisma.employee.aggregate.mockResolvedValue({
        _sum: { annualSalary: 120000 },
        _max: { annualSalary: 120000 },
        _min: { annualSalary: 120000 },
        _avg: { annualSalary: 120000 },
        _count: { id: 1 },
      });

      const updatedDashboard = await dashboardService.getDashboard(companyId);
      // cash = 1000 + 5000 - 1200 = 4800
      // payroll = 300 + 10000 = 10300
      // expenses = 500 + (1200 / 12) = 600
      // netBurn = 10300 + 600 - 200 = 10700
      // runway = 4800 / 10700 = 0.45
      expect(updatedDashboard.availableCash).toBe(4800);
      expect(updatedDashboard.totalRaised).toBe(5000);
      expect(updatedDashboard.monthlyPayroll).toBe(10300);
      expect(updatedDashboard.monthlyExpenses).toBe(600);
      expect(updatedDashboard.monthlyBurn).toBe(10700);
      expect(updatedDashboard.runwayMonths).toBe(0.45);

      // Case 3: ScenarioService uses the same combined baseline metrics
      prisma.company.findUnique.mockResolvedValueOnce({ id: companyId, currency: 'USD' });
      const sim = await scenarioService.simulateScenario(companyId, {
        additionalCash: 5200,
        additionalBurn: 0,
        additionalRevenue: 700,
      });
      expect(sim.baseline.cash).toBe(4800);
      expect(sim.baseline.burn).toBe(10700);
      expect(sim.baseline.revenue).toBe(200);
      expect(sim.simulated.cash).toBe(10000);
      expect(sim.simulated.burn).toBe(10000);
      expect(sim.simulated.runway).toBe(1);
    });

    it('enforces company isolation on GET/PUT /api/v1/company/:id/financial-baseline', async () => {
      const tokenOther = jwt.sign(
        { id: 'u2', email: 'other@b.io', role: 'FOUNDER', companyId: otherCompanyId },
        jwtSecret,
        { expiresIn: '1h' },
      );

      const unauth = await request(app).get(`/api/v1/company/${companyId}/financial-baseline`);
      expect(unauth.statusCode).toBe(401);

      const forbidden = await request(app)
        .put(`/api/v1/company/${companyId}/financial-baseline`)
        .set('Authorization', `Bearer ${tokenOther}`)
        .send({ currentCash: 9999 });
      expect(forbidden.statusCode).toBe(403);
    });
  });
});
