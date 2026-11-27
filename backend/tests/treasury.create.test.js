import { jest } from '@jest/globals';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { Prisma } from '@prisma/client';
import app from '../src/app.js';
import prisma from '../src/config/prisma.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

describe('POST /api/v1/treasury & Global Prisma Error Translation', () => {
  const companyId = 'a0000000-0000-0000-0000-000000000099';
  const token = jwt.sign(
    { userId: 'u-treasury-1', companyId },
    process.env.JWT_SECRET || 'test_secret',
    { expiresIn: '1h' },
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('creates treasury investment (201) from exact Flutter Web payload without body companyId', async () => {
    const exactUiPayload = {
      name: 's',
      assetType: 'Bonds / T-Bills',
      totalInvested: 100,
      currency: 'USD',
      expectedYield: 5.45,
      investmentDate: '2026-11-27',
      maturityDate: '2031-05-26',
    };

    const mockCreated = {
      id: 'inv-ui-1',
      companyId,
      assetType: 'BOND',
      name: 's',
      ticker: null,
      units: null,
      purchasePrice: 100,
      currentPrice: null,
      totalInvested: 100,
      currentValue: 100,
      currency: 'USD',
      investmentDate: new Date('2026-11-27T00:00:00.000Z'),
      maturityDate: new Date('2031-05-26T00:00:00.000Z'),
      interestRate: 0.0545,
      notes: null,
    };

    prisma.treasuryInvestment.create.mockResolvedValueOnce(mockCreated);

    const res = await request(app)
      .post('/api/v1/treasury')
      .set('Authorization', `Bearer ${token}`)
      .send(exactUiPayload);

    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.assetType).toBe('BOND');

    expect(prisma.treasuryInvestment.create).toHaveBeenCalledTimes(1);
    const prismaArg = prisma.treasuryInvestment.create.mock.calls[0][0];
    expect(prismaArg.data).toEqual({
      companyId,
      assetType: 'BOND',
      name: 's',
      ticker: null,
      units: null,
      purchasePrice: 100,
      currentPrice: null,
      totalInvested: 100,
      currentValue: 100,
      currency: 'USD',
      investmentDate: new Date('2026-11-27T00:00:00.000Z'),
      maturityDate: new Date('2031-05-26T00:00:00.000Z'),
      interestRate: 0.0545,
      notes: null,
    });
    // Ensure unknown keys from UI payload were stripped before Prisma create
    expect(prismaArg.data).not.toHaveProperty('expectedYield');
  });

  it('normalizes UI assetType labels, empty maturityDate, custodian/notes, and numeric aliases', async () => {
    prisma.treasuryInvestment.create.mockImplementation(async ({ data }) => ({
      id: 'inv-norm-1',
      ...data,
    }));

    const res = await request(app)
      .post('/api/v1/treasury')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'High Yield Cash',
        assetType: 'Cash / Money Market',
        amount: '25000',
        apy: '4.8',
        currency: 'usd',
        investmentDate: '2026-11-27T00:00:00.000', // Local Dart ISO string without Z
        maturityDate: '',
        custodian: 'Mercury Treasury',
      });

    expect(res.statusCode).toBe(201);
    const prismaData = prisma.treasuryInvestment.create.mock.calls[0][0].data;
    expect(prismaData.assetType).toBe('CASH');
    expect(prismaData.totalInvested).toBe(25000);
    expect(prismaData.purchasePrice).toBe(25000);
    expect(prismaData.currentValue).toBe(25000);
    expect(prismaData.interestRate).toBe(0.048);
    expect(prismaData.currency).toBe('USD');
    expect(prismaData.investmentDate).toBeInstanceOf(Date);
    expect(prismaData.maturityDate).toBeNull();
    expect(prismaData.notes).toBe('Custodian: Mercury Treasury');
    expect(prismaData).not.toHaveProperty('amount');
    expect(prismaData).not.toHaveProperty('apy');
    expect(prismaData).not.toHaveProperty('custodian');
  });

  it('maps Fixed Deposits, Mutual Funds, Stocks / ETFs, and Other labels cleanly', async () => {
    prisma.treasuryInvestment.create.mockImplementation(async ({ data }) => ({
      id: 'inv-map',
      ...data,
    }));

    const fdRes = await request(app)
      .post('/api/v1/treasury')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Bank CD',
        assetType: 'Fixed Deposits',
        totalInvested: 10000,
      });
    expect(fdRes.statusCode).toBe(201);
    expect(prisma.treasuryInvestment.create.mock.calls[0][0].data.assetType).toBe('FIXED_DEPOSIT');

    const otherRes = await request(app)
      .post('/api/v1/treasury')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Treasury Misc',
        assetType: 'Other',
        totalInvested: 500,
      });
    expect(otherRes.statusCode).toBe(201);
    expect(prisma.treasuryInvestment.create.mock.calls[1][0].data.assetType).toBe('CASH');

    const stockRes = await request(app)
      .post('/api/v1/treasury')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'S&P 500',
        assetType: 'Stocks / ETFs',
        symbol: 'voo',
        units: 10,
        purchasePrice: 500,
        totalInvested: 5000,
      });
    expect(stockRes.statusCode).toBe(201);
    expect(prisma.treasuryInvestment.create.mock.calls[2][0].data.assetType).toBe('STOCK');
    expect(prisma.treasuryInvestment.create.mock.calls[2][0].data.ticker).toBe('VOO');
  });

  it('returns HTTP 400 on malformed investmentDate or maturityDate', async () => {
    const res1 = await request(app)
      .post('/api/v1/treasury')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Bad Investment Date',
        assetType: 'Bonds / T-Bills',
        totalInvested: 100,
        investmentDate: 'not-a-valid-date',
      });

    expect(res1.statusCode).toBe(400);
    expect(res1.body.success).toBe(false);
    expect(res1.body.message).toMatch(/Invalid investment date/i);
    expect(prisma.treasuryInvestment.create).not.toHaveBeenCalled();

    const res2 = await request(app)
      .post('/api/v1/treasury')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Invalid Calendar Date',
        assetType: 'Bonds / T-Bills',
        totalInvested: 100,
        investmentDate: '2026-11-27',
        maturityDate: '2026-02-31',
      });

    expect(res2.statusCode).toBe(400);
    expect(res2.body.success).toBe(false);
    expect(res2.body.message).toMatch(/Invalid maturity date/i);
    expect(prisma.treasuryInvestment.create).not.toHaveBeenCalled();
  });

  it('returns HTTP 400 when companyId, name, or valid assetType is missing/invalid', async () => {
    const noCompany = await request(app)
      .post('/api/v1/treasury')
      .send({ name: 'Test', assetType: 'BOND', totalInvested: 100 });
    expect(noCompany.statusCode).toBe(400);

    const badAsset = await request(app)
      .post('/api/v1/treasury')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Test', assetType: 'REAL_ESTATE_NFT', totalInvested: 100 });
    expect(badAsset.statusCode).toBe(400);
    expect(badAsset.body.message).toMatch(/Unsupported assetType/i);
  });

  describe('Global Prisma Error Translation Middleware', () => {
    function createMockRes() {
      const res = {
        statusCode: 200,
        body: null,
        status(code) {
          this.statusCode = code;
          return this;
        },
        json(payload) {
          this.body = payload;
          return this;
        },
      };
      return res;
    }

    it('translates PrismaClientValidationError to HTTP 400', () => {
      const err = new Prisma.PrismaClientValidationError('Invalid argument', {
        clientVersion: '6.0.0',
      });
      const res = createMockRes();
      errorHandler(err, {}, res, () => {});
      expect(res.statusCode).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/Invalid data format/i);
    });

    it('translates PrismaClientKnownRequestError P2002 (409), P2003 (400), and P2025 (404)', () => {
      const p2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: '6.0.0',
        meta: { target: ['email'] },
      });
      const res2002 = createMockRes();
      errorHandler(p2002, {}, res2002, () => {});
      expect(res2002.statusCode).toBe(409);
      expect(res2002.body.code).toBe('P2002');

      const p2003 = new Prisma.PrismaClientKnownRequestError('FK constraint', {
        code: 'P2003',
        clientVersion: '6.0.0',
        meta: { field_name: 'companyId' },
      });
      const res2003 = createMockRes();
      errorHandler(p2003, {}, res2003, () => {});
      expect(res2003.statusCode).toBe(400);
      expect(res2003.body.code).toBe('P2003');

      const p2025 = new Prisma.PrismaClientKnownRequestError('Not found', {
        code: 'P2025',
        clientVersion: '6.0.0',
        meta: { cause: 'Record to update not found.' },
      });
      const res2025 = createMockRes();
      errorHandler(p2025, {}, res2025, () => {});
      expect(res2025.statusCode).toBe(404);
      expect(res2025.body.code).toBe('P2025');
    });
  });
});
