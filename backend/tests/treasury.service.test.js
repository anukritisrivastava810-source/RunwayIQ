import { jest } from '@jest/globals';
import request from 'supertest';
import app from '../src/app.js';
import prisma from '../src/config/prisma.js';
import { TreasuryService } from '../src/services/treasury.service.js';
import { MarketDataService } from '../src/services/marketData.service.js';

describe('TreasuryService — Multi-Currency FX Portfolio & Quote Valuation', () => {
  const companyId = 'a0000000-0000-0000-0000-000000000010';
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn();
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('converts foreign-currency holdings into company baseCurrency and returns dual-currency values', async () => {
    const marketData = new MarketDataService('fx_key', 'https://api.twelvedata.com', 1000, 900000);
    const treasuryService = new TreasuryService(marketData);

    prisma.treasuryInvestment.findMany.mockResolvedValueOnce([
      {
        id: 'inv-usd',
        companyId,
        assetType: 'STOCK',
        name: 'US Tech ETF',
        units: 10,
        purchasePrice: 100,
        currentPrice: 120,
        totalInvested: 1000,
        currentValue: 1200,
        currency: 'USD',
      },
      {
        id: 'inv-eur',
        companyId,
        assetType: 'STOCK',
        name: 'SAP SE',
        units: 10,
        purchasePrice: 100,
        currentPrice: 150,
        totalInvested: 1000,
        currentValue: 1500,
        currency: 'EUR',
      },
    ]);
    prisma.company.findUnique.mockResolvedValueOnce({ currency: 'USD' });

    // Mock EUR/USD = 1.10
    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ symbol: 'EUR/USD', rate: '1.10' }),
    });

    const summary = await treasuryService.getPortfolioSummary(companyId);

    expect(summary.baseCurrency).toBe('USD');
    // USD holding: invested=1000, value=1200
    // EUR holding @ 1.10: invested=1100, value=1650
    expect(summary.totalInvested).toBe(2100);
    expect(summary.portfolioValue).toBe(2850);
    expect(summary.investmentGainLoss).toBe(750);
    expect(summary.unconvertedCount).toBe(0);
    expect(summary.hasUnconvertedHoldings).toBe(false);

    const eurSummary = summary.holdings.find((h) => h.id === 'inv-eur');
    expect(eurSummary).toMatchObject({
      currency: 'EUR',
      nativeInvested: 1000,
      nativeCurrentValue: 1500,
      nativeUnrealizedPnl: 500,
      baseCurrency: 'USD',
      fxRate: 1.1,
      convertedInvested: 1100,
      convertedCurrentValue: 1650,
      convertedUnrealizedPnl: 550,
      fxStatus: 'LIVE',
    });
  });

  it('excludes unconverted foreign holdings when FX rate is unavailable without silently summing native amounts', async () => {
    const marketData = new MarketDataService('fx_key', 'https://api.twelvedata.com', 1000, 900000);
    const treasuryService = new TreasuryService(marketData);

    prisma.treasuryInvestment.findMany.mockResolvedValueOnce([
      {
        id: 'inv-usd',
        companyId,
        assetType: 'BOND',
        name: 'US T-Bill',
        totalInvested: 5000,
        currentValue: 5000,
        currency: 'USD',
      },
      {
        id: 'inv-inr',
        companyId,
        assetType: 'FIXED_DEPOSIT',
        name: 'HDFC FD',
        totalInvested: 500000, // 500k INR must NOT be silently added to 5k USD!
        currentValue: 500000,
        currency: 'INR',
      },
    ]);
    prisma.company.findUnique.mockResolvedValueOnce({ currency: 'USD' });

    // Provider fails for INR/USD
    global.fetch.mockRejectedValueOnce(new Error('Provider unreachable'));

    const summary = await treasuryService.getPortfolioSummary(companyId);

    expect(summary.baseCurrency).toBe('USD');
    expect(summary.totalInvested).toBe(5000);
    expect(summary.portfolioValue).toBe(5000);
    expect(summary.unconvertedCount).toBe(1);
    expect(summary.hasUnconvertedHoldings).toBe(true);
    expect(summary.unconvertedHoldings[0]).toMatchObject({
      id: 'inv-inr',
      currency: 'INR',
      nativeInvested: 500000,
      fxStatus: 'UNAVAILABLE',
    });
  });

  it('enriches getInvestmentQuote with converted base-currency valuation for foreign holdings', async () => {
    const marketData = new MarketDataService('fx_key', 'https://api.twelvedata.com', 1000, 900000);
    const treasuryService = new TreasuryService(marketData);

    prisma.treasuryInvestment.findUnique.mockResolvedValueOnce({
      id: 'inv-sap',
      companyId,
      name: 'SAP SE',
      assetType: 'STOCK',
      ticker: 'SAP',
      units: 10,
      purchasePrice: 100,
      totalInvested: 1000,
      currency: 'EUR',
    });
    prisma.treasuryInvestment.update.mockResolvedValueOnce({});
    prisma.company.findUnique.mockResolvedValueOnce({ currency: 'USD' });

    // 1. /price for SAP = 150 EUR
    // 2. /exchange_rate for EUR/USD = 1.20
    global.fetch
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ price: '150.00' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ symbol: 'EUR/USD', rate: '1.20' }),
      });

    const quote = await treasuryService.getInvestmentQuote('inv-sap', companyId);

    expect(quote).toMatchObject({
      ticker: 'SAP',
      currency: 'EUR',
      baseCurrency: 'USD',
      nativeInvested: 1000,
      nativeCurrentValue: 1500,
      nativeUnrealizedPnl: 500,
      fxRate: 1.2,
      convertedInvested: 1200,
      convertedCurrentValue: 1800,
      convertedUnrealizedPnl: 600,
      fxStatus: 'LIVE',
    });
  });

  it('GET /api/v1/treasury/company/:companyId/summary returns HTTP 200 summary payload', async () => {
    prisma.treasuryInvestment.findMany.mockResolvedValueOnce([
      {
        id: 'inv-1',
        companyId,
        assetType: 'CASH',
        name: 'Operating Cash',
        totalInvested: 10000,
        currentValue: 10000,
        currency: 'USD',
      },
    ]);
    prisma.company.findUnique.mockResolvedValueOnce({ currency: 'USD' });

    const res = await request(app).get(`/api/v1/treasury/company/${companyId}/summary`);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.baseCurrency).toBe('USD');
    expect(res.body.data.portfolioValue).toBe(10000);
  });
});
