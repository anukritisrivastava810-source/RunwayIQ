import jwt from 'jsonwebtoken';
import { AuthService } from '../src/services/auth.service.js';
import prisma from '../src/config/prisma.js';

describe('AuthService — Token Refresh & Session Validation', () => {
  const authService = new AuthService();
  const secret = process.env.JWT_SECRET || 'test_secret';

  const mockUser = {
    id: 'user-123',
    email: 'founder@runwayiq.com',
    role: 'FOUNDER',
    companyId: 'company-123',
    firstName: 'Ada',
    lastName: 'Lovelace',
    passwordHash: 'hashed-secret',
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('refreshes a valid JWT and preserves id, email, role, and companyId', async () => {
    const validToken = jwt.sign(
      {
        id: mockUser.id,
        email: mockUser.email,
        role: mockUser.role,
        companyId: mockUser.companyId,
      },
      secret,
      { expiresIn: '1h' }
    );

    prisma.user.findUnique.mockResolvedValueOnce(mockUser);

    const result = await authService.refreshToken(validToken);

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: mockUser.id },
    });
    expect(result.token).toBeDefined();
    expect(result.user.passwordHash).toBeUndefined();
    expect(result.user.id).toBe(mockUser.id);
    expect(result.user.companyId).toBe(mockUser.companyId);

    const decoded = jwt.verify(result.token, secret);
    expect(decoded.id).toBe(mockUser.id);
    expect(decoded.email).toBe(mockUser.email);
    expect(decoded.role).toBe(mockUser.role);
    expect(decoded.companyId).toBe(mockUser.companyId);
  });

  it('rejects missing or empty token with 401', async () => {
    await expect(authService.refreshToken('')).rejects.toMatchObject({
      statusCode: 401,
    });
    await expect(authService.refreshToken(null)).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it('rejects expired JWT with 401', async () => {
    const expiredToken = jwt.sign(
      {
        id: mockUser.id,
        email: mockUser.email,
        role: mockUser.role,
        companyId: mockUser.companyId,
      },
      secret,
      { expiresIn: -10 }
    );

    await expect(authService.refreshToken(expiredToken)).rejects.toMatchObject({
      statusCode: 401,
      message: expect.stringMatching(/expired/i),
    });
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('rejects invalid or tampered JWT with 401', async () => {
    await expect(authService.refreshToken('not.a.valid.jwt')).rejects.toMatchObject({
      statusCode: 401,
      message: expect.stringMatching(/invalid/i),
    });

    const wrongSecretToken = jwt.sign({ id: mockUser.id }, 'wrong-secret', {
      expiresIn: '1h',
    });
    await expect(authService.refreshToken(wrongSecretToken)).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it('rejects valid JWT if user no longer exists with 401', async () => {
    const validToken = jwt.sign(
      {
        id: 'deleted-user',
        email: 'gone@example.com',
        role: 'FOUNDER',
        companyId: 'company-123',
      },
      secret,
      { expiresIn: '1h' }
    );

    prisma.user.findUnique.mockResolvedValueOnce(null);

    await expect(authService.refreshToken(validToken)).rejects.toMatchObject({
      statusCode: 401,
      message: expect.stringMatching(/not found/i),
    });
  });
});
