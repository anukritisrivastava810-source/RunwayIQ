import { UserRepository } from '../repositories/user.repository.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { ApiError } from '../utils/ApiError.js';

const userRepository = new UserRepository();

export class AuthService {
  async registerFounder(data) {
    if (!data || !data.email || !data.password || !data.firstName || !data.lastName || !data.companyId) {
      throw new ApiError(400, 'All fields are required (email, password, firstName, lastName, companyId)');
    }

    const email = data.email.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      throw new ApiError(400, 'Invalid email format');
    }

    if (typeof data.password !== 'string' || data.password.length < 6) {
      throw new ApiError(400, 'Password must be at least 6 characters long');
    }

    const existingUser = await userRepository.findByEmail(email);
    if (existingUser) throw new ApiError(400, 'User already exists');

    const passwordHash = await bcrypt.hash(data.password, 10);
    const user = await userRepository.create({
      companyId: data.companyId,
      email,
      passwordHash,
      firstName: data.firstName.trim(),
      lastName: data.lastName.trim(),
      role: 'FOUNDER',
    });
    
    const { passwordHash: _, ...userWithoutPassword } = user;
    return userWithoutPassword;
  }

  _getJwtSecret() {
    return process.env.JWT_SECRET || 'supersecret';
  }

  _signToken(user, companyIdOverride) {
    return jwt.sign(
      {
        id: user.id,
        email: user.email,
        role: user.role,
        companyId: user.companyId ?? companyIdOverride ?? null,
      },
      this._getJwtSecret(),
      { expiresIn: '1d' }
    );
  }

  async login(email, password) {
    if (!email || !password) {
      throw new ApiError(400, 'Email and password are required');
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await userRepository.findByEmail(normalizedEmail);
    if (!user) throw new ApiError(401, 'Invalid credentials');

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) throw new ApiError(401, 'Invalid credentials');

    const token = this._signToken(user);

    const { passwordHash: _, ...userWithoutPassword } = user;
    return { user: userWithoutPassword, token };
  }

  async refreshToken(token) {
    if (!token || typeof token !== 'string' || !token.trim()) {
      throw new ApiError(401, 'Refresh token is required');
    }

    let decoded;
    try {
      decoded = jwt.verify(token.trim(), this._getJwtSecret());
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        throw new ApiError(401, 'Session expired. Please log in again.');
      }
      throw new ApiError(401, 'Invalid session token');
    }

    if (!decoded || !decoded.id) {
      throw new ApiError(401, 'Invalid session token payload');
    }

    const user = await userRepository.findById(decoded.id);
    if (!user) {
      throw new ApiError(401, 'User account not found');
    }

    const freshToken = this._signToken(user, decoded.companyId);
    const { passwordHash: _, ...userWithoutPassword } = user;
    return { user: userWithoutPassword, token: freshToken };
  }
}
