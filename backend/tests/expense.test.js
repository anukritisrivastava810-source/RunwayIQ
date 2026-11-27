import request from 'supertest';
import app from '../src/app.js';
import prisma from '../src/config/prisma.js';
import jwt from 'jsonwebtoken';

describe('Expense API (/api/v1/expenses)', () => {
  const token = jwt.sign(
    { userId: 'u-exp-1', companyId: 'comp-exp-123' },
    process.env.JWT_SECRET || 'supersecret',
    { expiresIn: '1h' }
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/v1/expenses', () => {
    it('creates expense with UI category string, recurrence label, and date string', async () => {
      const createdExpense = {
        id: 'exp-1',
        companyId: 'comp-exp-123',
        title: 'Main',
        category: 'OFFICE_RENT',
        amount: 20,
        currency: 'USD',
        recurrence: 'MONTHLY',
        expenseDate: new Date('2026-11-27T00:00:00.000Z'),
        description: null,
        vendor: null,
        isPaid: false,
      };

      prisma.expense.create.mockResolvedValueOnce(createdExpense);

      const res = await request(app)
        .post('/api/v1/expenses')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Main',
          category: 'Office Rent',
          amount: 20,
          currency: 'USD',
          recurrence: 'Monthly',
          date: '2026-11-27',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(prisma.expense.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          companyId: 'comp-exp-123',
          title: 'Main',
          category: 'OFFICE_RENT',
          amount: 20,
          currency: 'USD',
          recurrence: 'MONTHLY',
          expenseDate: expect.any(Date),
        }),
      });
    });

    it('falls back to req.user.companyId if companyId is omitted in body', async () => {
      prisma.expense.create.mockResolvedValueOnce({
        id: 'exp-2',
        companyId: 'comp-exp-123',
        title: 'AWS Hosting',
        amount: 150,
        category: 'CLOUD',
        currency: 'USD',
        recurrence: 'MONTHLY',
        expenseDate: new Date(),
      });

      const res = await request(app)
        .post('/api/v1/expenses')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'AWS Hosting',
          category: 'Cloud Services',
          amount: 150,
          recurrence: 'Monthly',
        });

      expect(res.status).toBe(201);
      expect(prisma.expense.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          companyId: 'comp-exp-123',
          category: 'CLOUD',
        }),
      });
    });

    it('returns 400 when title is missing or empty', async () => {
      const res = await request(app)
        .post('/api/v1/expenses')
        .set('Authorization', `Bearer ${token}`)
        .send({
          amount: 50,
          category: 'SOFTWARE',
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('title is required');
    });

    it('returns 400 when amount is negative or non-numeric', async () => {
      const res = await request(app)
        .post('/api/v1/expenses')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Bad Amount',
          amount: -25,
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('positive number');
    });

    it('returns 400 when expense date string is malformed', async () => {
      const res = await request(app)
        .post('/api/v1/expenses')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Bad Date',
          amount: 100,
          date: 'not-a-real-date',
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('Invalid expense date');
    });

    it('returns 400 when companyId is missing for unauthenticated request', async () => {
      const res = await request(app)
        .post('/api/v1/expenses')
        .send({
          title: 'No Company',
          amount: 100,
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('Company ID is required');
    });
  });
});
