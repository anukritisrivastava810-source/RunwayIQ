import { jest } from '@jest/globals';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import prisma from '../src/config/prisma.js';
import { env } from '../src/config/env.js';
import { cacheService } from '../src/services/cache.service.js';
import { MarketDataService } from '../src/services/marketData.service.js';
import { TreasuryService } from '../src/services/treasury.service.js';

describe('Safe Treasury & Stock/ETF Investment Advisor', () => {
  const companyA = 'a0000000-0000-0000-0000-000000000333';
  const companyB = 'b0000000-0000-0000-0000-000000000444';
  const jwtSecret = process.env.JWT_SECRET || 'supersecret';
  const originalFetch = global.fetch;

  let originalAiProvider;
  let originalAiModel;
  let originalAiBaseUrl;
  let originalOpenAiKey;
  let originalGeminiKey;
  let originalTwelveDataKey;

  const makeToken = (companyId) =>
    jwt.sign({ id: 'user-inv-1', email: 'founder@acme.io', role: 'FOUNDER', companyId }, jwtSecret, {
      expiresIn: '1h',
    });

  beforeEach(async () => {
    jest.clearAllMocks();
    await cacheService.clear();
    global.fetch = jest.fn();

    originalAiProvider = env.aiProvider;
    originalAiModel = env.aiModel;
    originalAiBaseUrl = env.aiBaseUrl;
    originalOpenAiKey = env.openaiApiKey;
    originalGeminiKey = env.geminiApiKey;
    originalTwelveDataKey = process.env.TWELVE_DATA_API_KEY;

    env.aiProvider = 'openai';
    env.aiModel = 'nvidia/llama-3.1-nemotron-70b-instruct';
    env.aiBaseUrl = 'https://integrate.api.nvidia.com/v1';
    env.openaiApiKey = null;
    env.geminiApiKey = null;
  });

  afterEach(() => {
    env.aiProvider = originalAiProvider;
    env.aiModel = originalAiModel;
    env.aiBaseUrl = originalAiBaseUrl;
    env.openaiApiKey = originalOpenAiKey;
    env.geminiApiKey = originalGeminiKey;
    process.env.TWELVE_DATA_API_KEY = originalTwelveDataKey;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  const mockDashboardState = ({ availableCash = 500000, monthlyBurn = 25000 }) => {
    prisma.companyFinancialBaseline.findUnique.mockResolvedValue({
      companyId: companyA,
      currentCash: String(availableCash),
      monthlyRevenue: '0',
      monthlyExpenses: String(monthlyBurn),
      monthlyPayroll: '0',
      calculatedAvailableCash: String(availableCash),
      calculatedMonthlyBurn: String(monthlyBurn),
    });
    prisma.company.findUnique.mockResolvedValue({ id: companyA, currency: 'USD' });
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
  };

  describe('MarketDataService.getSafeInvestmentCandidates', () => {
    it('fetches batch /quote and /time_series (2 calls) and caches snapshot for 20 minutes', async () => {
      const md = new MarketDataService('td-key', 'https://api.twelvedata.com');

      global.fetch
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            SGOV: { close: '100.80', currency: 'USD' },
            BIL: { close: '91.60', currency: 'USD' },
            BND: { close: '73.10', currency: 'USD' },
            VOO: { close: '520.00', currency: 'USD' },
            SCHD: { close: '83.50', currency: 'USD' },
            MSFT: { close: '435.00', currency: 'USD' },
            AAPL: { close: '231.00', currency: 'USD' },
            'BRK.B': { close: '465.00', currency: 'USD' },
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            SGOV: { values: [{ close: '100.80' }, { close: '100.70' }] },
            VOO: { values: [{ close: '520.00' }, { close: '433.33' }] },
          }),
        });

      const first = await md.getSafeInvestmentCandidates();
      expect(global.fetch).toHaveBeenCalledTimes(2);
      expect(first.source).toBe('LIVE');
      expect(first.cached).toBe(false);
      expect(first.candidates).toHaveLength(8);
      const voo = first.candidates.find(c => c.ticker === 'VOO');
      expect(voo.livePrice).toBe(520);
      expect(voo.isLiveQuote).toBe(true);
      expect(voo.trailing1yReturnPercent).toBeGreaterThan(20);

      // Second call hits 20-minute CacheService cache with zero additional API calls
      const second = await md.getSafeInvestmentCandidates();
      expect(global.fetch).toHaveBeenCalledTimes(2);
      expect(second.cached).toBe(true);
      expect(second.cacheStatus).toBe('HIT');
    });

    it('falls back to realistic reference metrics when API key is missing or provider rate-limits', async () => {
      const mdNoKey = new MarketDataService(null, 'https://api.twelvedata.com');
      const noKeyResult = await mdNoKey.getSafeInvestmentCandidates();
      expect(global.fetch).not.toHaveBeenCalled();
      expect(noKeyResult.source).toBe('REFERENCE_FALLBACK');
      expect(noKeyResult.isFallback).toBe(true);
      expect(noKeyResult.candidates).toHaveLength(8);

      await cacheService.clear();
      const mdRateLimited = new MarketDataService('td-key', 'https://api.twelvedata.com');
      global.fetch
        .mockResolvedValueOnce({
          ok: false,
          status: 429,
          json: async () => ({ status: 'error', code: 429, message: 'API credits exhausted' }),
        })
        .mockResolvedValueOnce({
          ok: false,
          status: 429,
          json: async () => ({ status: 'error', code: 429, message: 'API credits exhausted' }),
        });

      const rateLimitResult = await mdRateLimited.getSafeInvestmentCandidates();
      expect(rateLimitResult.source).toBe('REFERENCE_FALLBACK');
      expect(rateLimitResult.isFallback).toBe(true);
      expect(rateLimitResult.candidates.some(c => c.ticker === 'SGOV')).toBe(true);
    });
  });

  describe('TreasuryService.getSafeInvestmentRecommendations & Guardrails', () => {
    it('enforces 6-month reserve and forces ultra_safe when runway < 6 months', async () => {
      // Cash $100k, Burn $25k/mo => Runway = 4 months (< 6), Reserve = $150k => Surplus = $0
      mockDashboardState({ availableCash: 100000, monthlyBurn: 25000 });
      const md = new MarketDataService(null);
      const service = new TreasuryService(md);

      const rec = await service.getSafeInvestmentRecommendations(companyA, {
        riskProfile: 'balanced',
        horizonMonths: 12,
      });

      expect(rec.requestedRiskProfile).toBe('balanced');
      expect(rec.effectiveRiskProfile).toBe('ultra_safe');
      expect(rec.guardrail.guardrailTriggered).toBe(true);
      expect(rec.guardrail.protectedReserve).toBe(150000);
      expect(rec.guardrail.investableSurplus).toBe(0);
      expect(rec.recommendations.every(r => r.riskTier === 'ultra_safe')).toBe(true);
      expect(rec.projection.expectedReturn).toBe(0);
    });

    it('uses NVIDIA NIM AI with enable_thinking:false when configured and falls back cleanly on error', async () => {
      // Cash $500k, Burn $25k/mo => Runway = 20 months, Reserve = $150k => Surplus = $350k
      mockDashboardState({ availableCash: 500000, monthlyBurn: 25000 });
      env.openaiApiKey = 'nvapi-secret-test';

      // Prime cache with live market data
      const md = new MarketDataService('td-key');
      global.fetch
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            SGOV: { close: '100.50', currency: 'USD' },
            BIL: { close: '91.50', currency: 'USD' },
            BND: { close: '72.90', currency: 'USD' },
            VOO: { close: '518.00', currency: 'USD' },
            SCHD: { close: '83.00', currency: 'USD' },
            MSFT: { close: '430.00', currency: 'USD' },
            AAPL: { close: '230.00', currency: 'USD' },
            'BRK.B': { close: '464.00', currency: 'USD' },
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            VOO: { values: [{ close: '518.00' }, { close: '440.00' }] },
          }),
        });
      await md.getSafeInvestmentCandidates();

      // Next fetch call is NVIDIA NIM LLM completion
      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  allocations: [
                    { ticker: 'SGOV', allocationPercent: 60, rationale: 'Primary T-bill liquidity anchor.' },
                    { ticker: 'BND', allocationPercent: 25, rationale: 'Investment-grade bond yield.' },
                    { ticker: 'VOO', allocationPercent: 15, rationale: 'Measured S&P 500 upside.' },
                  ],
                  annualizedYieldPercent: 4.3,
                  conservativeAnnualizedPercent: 4.5,
                  expectedAnnualizedPercent: 7.2,
                  summaryRationale: 'Preserves 6 months cash while earning T-bill + broad index yield.',
                }),
              },
            },
          ],
        }),
      });

      const service = new TreasuryService(md);
      const llmRec = await service.getSafeInvestmentRecommendations(companyA, {
        riskProfile: 'conservative',
        horizonMonths: 12,
      });

      expect(llmRec.analysisSource).toBe('llm');
      expect(llmRec.sourceLabel).toBe('Live Market + AI');
      expect(llmRec.guardrail.investableSurplus).toBe(350000);
      expect(llmRec.recommendations).toHaveLength(3);
      expect(llmRec.recommendations[0].allocatedAmount).toBe(210000);

      // Verify NVIDIA NIM request included enable_thinking: false
      const nimCallBody = JSON.parse(global.fetch.mock.calls[2][1].body);
      expect(nimCallBody.chat_template_kwargs).toEqual({ enable_thinking: false });

      // Now test deterministic fallback when NVIDIA NIM fails
      global.fetch.mockRejectedValueOnce(new Error('NIM timeout'));
      const fallbackRec = await service.getSafeInvestmentRecommendations(companyA, {
        riskProfile: 'conservative',
        horizonMonths: 6,
      });

      expect(fallbackRec.analysisSource).toBe('deterministic');
      expect(fallbackRec.sourceLabel).toBe('Market + Analytical Engine');
      expect(fallbackRec.horizonMonths).toBe(6);
      expect(fallbackRec.recommendations.length).toBeGreaterThan(0);
      const sumAllocated = fallbackRec.recommendations.reduce((s, r) => s + r.allocatedAmount, 0);
      expect(sumAllocated).toBeCloseTo(350000, 1);
    });
  });

  describe('GET /api/v1/treasury/recommendations Endpoint', () => {
    it('enforces auth (401), company isolation (403), param validation (400), and returns 200', async () => {
      const unauth = await request(app).get('/api/v1/treasury/recommendations');
      expect(unauth.statusCode).toBe(401);

      const tokenA = makeToken(companyA);
      const crossCompany = await request(app)
        .get(`/api/v1/treasury/recommendations?companyId=${companyB}`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(crossCompany.statusCode).toBe(403);

      const badRisk = await request(app)
        .get('/api/v1/treasury/recommendations?riskProfile=yolo')
        .set('Authorization', `Bearer ${tokenA}`);
      expect(badRisk.statusCode).toBe(400);

      const badHorizon = await request(app)
        .get('/api/v1/treasury/recommendations?horizonMonths=24')
        .set('Authorization', `Bearer ${tokenA}`);
      expect(badHorizon.statusCode).toBe(400);

      mockDashboardState({ availableCash: 400000, monthlyBurn: 20000 });
      const okRes = await request(app)
        .get('/api/v1/treasury/recommendations?riskProfile=balanced&horizonMonths=6')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(okRes.statusCode).toBe(200);
      expect(okRes.body.success).toBe(true);
      expect(okRes.body.data.companyId).toBe(companyA);
      expect(okRes.body.data.guardrail.protectedReserve).toBe(120000);
      expect(okRes.body.data.guardrail.investableSurplus).toBe(280000);
      expect(okRes.body.data.horizonMonths).toBe(6);
      expect(okRes.body.data.recommendations.length).toBeGreaterThan(0);
    });
  });
});
