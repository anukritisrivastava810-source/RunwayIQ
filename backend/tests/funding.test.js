import { jest } from '@jest/globals';
import request from 'supertest';
import app from '../src/app.js';
import { prismaMock } from './mocks/prisma.mock.js';

describe('FundingRound API & Service — Equity Percentage & Overflow Fix', () => {
  const companyId = 'a0000000-0000-0000-0000-000000000001';
  const investorId = 'b0000000-0000-0000-0000-000000000002';
  const fundingRoundId = 'c0000000-0000-0000-0000-000000000003';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/v1/funding — Creation & Equity Percent Validation', () => {
    it('successfully creates funding round with equityPercent: 10 (onboarding payload)', async () => {
      prismaMock.company.findUnique.mockResolvedValueOnce({ id: companyId, name: 'Acme Corp' });
      prismaMock.investor.findUnique.mockResolvedValueOnce({ id: investorId, name: 'Sequoia Surge' });

      const payload = {
        companyId,
        investorId,
        roundType: 'SEED',
        amountRaised: 30,
        currency: 'USD',
        equityPercent: 10,
        closedAt: new Date().toISOString(),
      };

      prismaMock.fundingRound.create.mockResolvedValueOnce({
        id: fundingRoundId,
        ...payload,
        equityPercent: 10,
        amountRaised: 30,
        preMoneyVal: null,
        postMoneyVal: null,
        notes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const res = await request(app)
        .post('/api/v1/funding')
        .send(payload);

      expect(res.statusCode).toBe(201);
      expect(res.body.id).toBe(fundingRoundId);
      expect(res.body.equityPercent).toBe(10);
      expect(res.body.amountRaised).toBe(30);

      expect(prismaMock.fundingRound.create).toHaveBeenCalledTimes(1);
      const callData = prismaMock.fundingRound.create.mock.calls[0][0].data;
      expect(callData.equityPercent).toBe(10);
      expect(callData.amountRaised).toBe(30);
    });

    it('successfully creates funding round with valid equity percentages: 0, 10, 25.5, and 100', async () => {
      const validPercentages = [0, 10, 25.5, 100];

      for (const eq of validPercentages) {
        prismaMock.company.findUnique.mockResolvedValueOnce({ id: companyId, name: 'Acme Corp' });
        prismaMock.investor.findUnique.mockResolvedValueOnce({ id: investorId, name: 'Sequoia Surge' });

        const payload = {
          companyId,
          investorId,
          roundType: 'SERIES_A',
          amountRaised: 1000000,
          currency: 'USD',
          equityPercent: eq,
          closedAt: new Date().toISOString(),
        };

        prismaMock.fundingRound.create.mockResolvedValueOnce({
          id: `fr-${eq}`,
          ...payload,
          equityPercent: eq,
        });

        const res = await request(app)
          .post('/api/v1/funding')
          .send(payload);

        expect(res.statusCode).toBe(201);
        expect(res.body.equityPercent).toBe(eq);

        const callData = prismaMock.fundingRound.create.mock.calls[prismaMock.fundingRound.create.mock.calls.length - 1][0].data;
        expect(callData.equityPercent).toBe(eq);
      }
    });

    it('allows creating funding round without equityPercent (optional field)', async () => {
      prismaMock.company.findUnique.mockResolvedValueOnce({ id: companyId, name: 'Acme Corp' });
      prismaMock.investor.findUnique.mockResolvedValueOnce({ id: investorId, name: 'Sequoia Surge' });

      const payload = {
        companyId,
        investorId,
        roundType: 'GRANT',
        amountRaised: 50000,
        currency: 'USD',
        closedAt: new Date().toISOString(),
      };

      prismaMock.fundingRound.create.mockResolvedValueOnce({
        id: fundingRoundId,
        ...payload,
        equityPercent: null,
      });

      const res = await request(app)
        .post('/api/v1/funding')
        .send(payload);

      expect(res.statusCode).toBe(201);
      expect(res.body.equityPercent).toBeNull();
    });

    it('rejects invalid equity percentages outside the permitted 0-100 range', async () => {
      const invalidValues = [-1, -0.01, 100.1, 150, 'not-a-number'];

      for (const badValue of invalidValues) {
        prismaMock.company.findUnique.mockResolvedValueOnce({ id: companyId, name: 'Acme Corp' });
        prismaMock.investor.findUnique.mockResolvedValueOnce({ id: investorId, name: 'Sequoia Surge' });

        const payload = {
          companyId,
          investorId,
          roundType: 'SEED',
          amountRaised: 500000,
          currency: 'USD',
          equityPercent: badValue,
          closedAt: new Date().toISOString(),
        };

        const res = await request(app)
          .post('/api/v1/funding')
          .send(payload);

        expect(res.statusCode).toBe(400);
        expect(res.body.success).toBe(false);
        expect(res.body.message).toMatch(/Invalid value for equityPercent: must be between 0 and 100/i);
        expect(prismaMock.fundingRound.create).not.toHaveBeenCalled();
      }
    });

    it('rejects creation when required fields are missing', async () => {
      const res = await request(app)
        .post('/api/v1/funding')
        .send({
          companyId,
          // missing investorId, roundType, amountRaised, closedAt
        });

      expect(res.statusCode).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/required fields/i);
      expect(prismaMock.fundingRound.create).not.toHaveBeenCalled();
    });

    it('returns 404/400 when referenced Company does not exist', async () => {
      prismaMock.company.findUnique.mockResolvedValueOnce(null);

      const res = await request(app)
        .post('/api/v1/funding')
        .send({
          companyId: 'non-existent-company',
          investorId,
          roundType: 'SEED',
          amountRaised: 100000,
          closedAt: new Date().toISOString(),
        });

      expect(res.statusCode).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/Company not found/i);
      expect(prismaMock.fundingRound.create).not.toHaveBeenCalled();
    });

    it('returns 404/400 when referenced Investor does not exist', async () => {
      prismaMock.company.findUnique.mockResolvedValueOnce({ id: companyId });
      prismaMock.investor.findUnique.mockResolvedValueOnce(null);

      const res = await request(app)
        .post('/api/v1/funding')
        .send({
          companyId,
          investorId: 'non-existent-investor',
          roundType: 'SEED',
          amountRaised: 100000,
          closedAt: new Date().toISOString(),
        });

      expect(res.statusCode).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/Investor not found/i);
      expect(prismaMock.fundingRound.create).not.toHaveBeenCalled();
    });
  });

  describe('PUT /api/v1/funding/:id — Update & Equity Percent Validation', () => {
    it('successfully updates equityPercent with valid percentage', async () => {
      prismaMock.fundingRound.findUnique.mockResolvedValueOnce({
        id: fundingRoundId,
        companyId,
        investorId,
        equityPercent: 10,
      });

      prismaMock.fundingRound.update.mockResolvedValueOnce({
        id: fundingRoundId,
        companyId,
        investorId,
        equityPercent: 15.5,
      });

      const res = await request(app)
        .put(`/api/v1/funding/${fundingRoundId}`)
        .send({ equityPercent: 15.5 });

      expect(res.statusCode).toBe(200);
      expect(res.body.equityPercent).toBe(15.5);
      expect(prismaMock.fundingRound.update).toHaveBeenCalledWith({
        where: { id: fundingRoundId },
        data: expect.objectContaining({ equityPercent: 15.5 }),
      });
    });

    it('rejects update with invalid equityPercent (< 0 or > 100)', async () => {
      prismaMock.fundingRound.findUnique.mockResolvedValueOnce({
        id: fundingRoundId,
        companyId,
        investorId,
      });

      const res = await request(app)
        .put(`/api/v1/funding/${fundingRoundId}`)
        .send({ equityPercent: 101 });

      expect(res.statusCode).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/Invalid value for equityPercent/i);
      expect(prismaMock.fundingRound.update).not.toHaveBeenCalled();
    });
  });

  describe('GET & DELETE /api/v1/funding', () => {
    it('retrieves funding round by ID', async () => {
      prismaMock.fundingRound.findUnique.mockResolvedValueOnce({
        id: fundingRoundId,
        companyId,
        investorId,
        roundType: 'SEED',
        amountRaised: 1000000,
        equityPercent: 12.5,
        currency: 'USD',
      });

      const res = await request(app).get(`/api/v1/funding/${fundingRoundId}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.id).toBe(fundingRoundId);
      expect(res.body.equityPercent).toBe(12.5);
    });

    it('retrieves funding rounds by company ID', async () => {
      prismaMock.company.findUnique.mockResolvedValueOnce({ id: companyId });
      prismaMock.fundingRound.findMany.mockResolvedValueOnce([
        { id: fundingRoundId, companyId, equityPercent: 10 },
      ]);

      const res = await request(app).get(`/api/v1/funding/company/${companyId}`);

      expect(res.statusCode).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body).toHaveLength(1);
      expect(res.body[0].equityPercent).toBe(10);
    });

    it('deletes funding round by ID', async () => {
      prismaMock.fundingRound.findUnique.mockResolvedValueOnce({ id: fundingRoundId });
      prismaMock.fundingRound.delete.mockResolvedValueOnce({ id: fundingRoundId });

      const res = await request(app).delete(`/api/v1/funding/${fundingRoundId}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(prismaMock.fundingRound.delete).toHaveBeenCalledWith({ where: { id: fundingRoundId } });
    });
  });
});
