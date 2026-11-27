import { jest } from '@jest/globals';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import prisma from '../src/config/prisma.js';
import { env } from '../src/config/env.js';

describe('AI Controller (/api/v1/ai)', () => {
  const companyA = 'company-a-uuid';
  const companyB = 'company-b-uuid';
  const jwtSecret = process.env.JWT_SECRET || 'supersecret';

  const makeToken = (companyId) =>
    jwt.sign({ id: 'user-1', email: 'founder@test.com', role: 'FOUNDER', companyId }, jwtSecret, {
      expiresIn: '1h',
    });

  beforeEach(() => {
    jest.clearAllMocks();
    env.geminiApiKey = null;
    env.openaiApiKey = null;

    prisma.company.findUnique.mockResolvedValue({ id: companyA, currency: 'USD', initialCash: 250000 });
    prisma.expense.aggregate.mockResolvedValue({
      _sum: { amount: 0 },
      _avg: { amount: 0 },
      _max: { amount: 0 },
      _min: { amount: 0 },
    });
    prisma.expense.findMany.mockResolvedValue([]);
    prisma.expense.groupBy.mockResolvedValue([]);
    prisma.employee.aggregate.mockResolvedValue({
      _sum: { annualSalary: 0 },
      _max: { annualSalary: 0 },
      _min: { annualSalary: 0 },
      _avg: { annualSalary: 0 },
      _count: { id: 0 },
    });
    prisma.employee.count.mockResolvedValue(0);
    prisma.employee.findMany.mockResolvedValue([]);
    prisma.fundingRound.aggregate.mockResolvedValue({
      _sum: { amountRaised: 0, equityPercent: 0 },
      _avg: { amountRaised: 0 },
      _max: { amountRaised: 0 },
    });
    prisma.fundingRound.findFirst.mockResolvedValue(null);
    prisma.fundingRound.findMany.mockResolvedValue([]);
    prisma.treasuryInvestment.findMany.mockResolvedValue([]);
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).post('/api/v1/ai/advisor').send({ message: 'Hello' });
    expect(res.statusCode).toBe(401);
  });

  it('returns 403 (not 401) when valid JWT lacks companyId context', async () => {
    const tokenWithoutCompany = jwt.sign(
      { id: 'user-no-co', email: 'noco@test.com', role: 'FOUNDER', companyId: null },
      jwtSecret,
      { expiresIn: '1h' },
    );

    const insightsRes = await request(app)
      .get('/api/v1/ai/insights')
      .set('Authorization', `Bearer ${tokenWithoutCompany}`);
    expect(insightsRes.statusCode).toBe(403);
    expect(insightsRes.body.message).toMatch(/Company context not found/i);

    const advisorRes = await request(app)
      .post('/api/v1/ai/advisor')
      .set('Authorization', `Bearer ${tokenWithoutCompany}`)
      .send({ message: 'Hello' });
    expect(advisorRes.statusCode).toBe(403);
  });

  it('rejects cross-company access attempts with 403', async () => {
    const token = makeToken(companyA);
    const res = await request(app)
      .post('/api/v1/ai/advisor')
      .set('Authorization', `Bearer ${token}`)
      .send({ companyId: companyB, message: 'Show company B burn' });

    expect(res.statusCode).toBe(403);
  });

  it('returns 200 with deterministic response when no LLM key is configured', async () => {
    const token = makeToken(companyA);
    const res = await request(app)
      .post('/api/v1/ai/advisor')
      .set('Authorization', `Bearer ${token}`)
      .send({ message: 'Analyze my burn rate' });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.source).toBe('deterministic');
    expect(typeof res.body.data.reply).toBe('string');
    expect(res.body.data.metricsSnapshot).toBeDefined();
    expect(Array.isArray(res.body.data.insights)).toBe(true);
  });

  it('supports GET /api/v1/ai/insights for initial quick insights', async () => {
    const token = makeToken(companyA);
    const res = await request(app)
      .get('/api/v1/ai/insights')
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.source).toBe('deterministic');
    expect(res.body.data.metricsSnapshot.availableCash).toBeDefined();
  });

  it('returns 400 when message exceeds 1000 characters', async () => {
    const token = makeToken(companyA);
    const res = await request(app)
      .post('/api/v1/ai/advisor')
      .set('Authorization', `Bearer ${token}`)
      .send({ message: 'x'.repeat(1001) });

    expect(res.statusCode).toBe(400);
  });
});
