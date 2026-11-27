import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import prisma from '../src/config/prisma.js';
import bcrypt from 'bcryptjs';

describe('Auth Controller', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/v1/auth/login', () => {
    it('returns 200 and token for valid credentials', async () => {
      const password = 'password123';
      const hash = await bcrypt.hash(password, 10);
      
      prisma.user.findUnique.mockResolvedValueOnce({
        id: 'user-123',
        email: 'test@example.com',
        passwordHash: hash,
        role: 'FOUNDER',
        companyId: 'company-123'
      });

      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'test@example.com', password });

      expect(res.statusCode).toEqual(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.token).toBeDefined();
      expect(res.body.data.user.passwordHash).toBeUndefined();
    });

    it('returns 401 for invalid credentials', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(null);

      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'test@example.com', password: 'wrong' });

      expect(res.statusCode).toEqual(401);
      expect(res.body.success).toBe(false);
    });
    it('returns 400 when email or password is missing', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: '' });

      expect(res.statusCode).toEqual(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/required/i);
    });
  });

  describe('POST /api/v1/auth/register', () => {
    it('returns 201 and user object on successful registration', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(null);
      prisma.user.create.mockResolvedValueOnce({
        id: 'user-new',
        email: 'founder@example.com',
        firstName: 'Alice',
        lastName: 'Smith',
        role: 'FOUNDER',
        companyId: 'company-new',
        passwordHash: 'hashed-secret',
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({
          email: 'founder@example.com',
          password: 'securePassword123',
          firstName: 'Alice',
          lastName: 'Smith',
          companyId: 'company-new',
        });

      expect(res.statusCode).toEqual(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.email).toBe('founder@example.com');
      expect(res.body.data.passwordHash).toBeUndefined();
    });

    it('returns 400 when user already exists', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'existing-id', email: 'founder@example.com' });

      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({
          email: 'founder@example.com',
          password: 'securePassword123',
          firstName: 'Alice',
          lastName: 'Smith',
          companyId: 'company-new',
        });

      expect(res.statusCode).toEqual(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/already exists/i);
    });

    it('returns 400 for invalid email format', async () => {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({
          email: 'not-an-email',
          password: 'securePassword123',
          firstName: 'Alice',
          lastName: 'Smith',
          companyId: 'company-new',
        });

      expect(res.statusCode).toEqual(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/Invalid email format/i);
    });

    it('returns 400 for password less than 6 characters', async () => {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({
          email: 'founder@example.com',
          password: '123',
          firstName: 'Alice',
          lastName: 'Smith',
          companyId: 'company-new',
        });

      expect(res.statusCode).toEqual(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/at least 6 characters/i);
    });

    it('returns 400 when required fields are missing', async () => {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({
          email: 'founder@example.com',
        });

      expect(res.statusCode).toEqual(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/required/i);
    });
  });

  describe('POST /api/v1/auth/logout', () => {
    it('returns 200 on successful logout', async () => {
      const res = await request(app).post('/api/v1/auth/logout');
      expect(res.statusCode).toEqual(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe('POST /api/v1/auth/refresh', () => {
    const secret = process.env.JWT_SECRET || 'test_secret';

    it('returns 200 and a fresh JWT when Authorization Bearer token is valid', async () => {
      const token = jwt.sign(
        {
          id: 'user-123',
          email: 'test@example.com',
          role: 'FOUNDER',
          companyId: 'company-123',
        },
        secret,
        { expiresIn: '1h' }
      );

      prisma.user.findUnique.mockResolvedValueOnce({
        id: 'user-123',
        email: 'test@example.com',
        role: 'FOUNDER',
        companyId: 'company-123',
        passwordHash: 'hashed',
      });

      const res = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Authorization', `Bearer ${token}`);

      expect(res.statusCode).toEqual(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.token).toBeDefined();
      expect(res.body.data.user.passwordHash).toBeUndefined();
      const decoded = jwt.verify(res.body.data.token, secret);
      expect(decoded.companyId).toBe('company-123');
      expect(decoded.role).toBe('FOUNDER');
    });

    it('returns 401 when token is expired', async () => {
      const expiredToken = jwt.sign(
        { id: 'user-123', email: 'test@example.com', role: 'FOUNDER', companyId: 'company-123' },
        secret,
        { expiresIn: -5 }
      );

      const res = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ token: expiredToken });

      expect(res.statusCode).toEqual(401);
      expect(res.body.success).toBe(false);
    });

    it('returns 401 when token is missing or invalid', async () => {
      const missingRes = await request(app).post('/api/v1/auth/refresh').send({});
      expect(missingRes.statusCode).toEqual(401);

      const invalidRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Authorization', 'Bearer bad-token');
      expect(invalidRes.statusCode).toEqual(401);
    });
  });
});
