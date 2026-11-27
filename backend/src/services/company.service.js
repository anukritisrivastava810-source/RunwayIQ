import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../config/prisma.js';
import companyRepository from '../repositories/company.repository.js';
import { ApiError } from '../utils/ApiError.js';

const VALID_STAGES = new Set([
  'IDEA',
  'PRE_SEED',
  'SEED',
  'SERIES_A',
  'SERIES_B',
  'SERIES_C',
  'GROWTH',
  'IPO',
]);

function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function normalizeStage(stage) {
  if (!stage || typeof stage !== 'string') return 'PRE_SEED';
  const upper = stage.trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (VALID_STAGES.has(upper)) return upper;
  switch (stage.trim().toLowerCase()) {
    case 'idea':
    case 'bootstrapped':
      return 'IDEA';
    case 'pre-seed':
    case 'preseed':
      return 'PRE_SEED';
    case 'seed':
      return 'SEED';
    case 'series a':
      return 'SERIES_A';
    case 'series b':
      return 'SERIES_B';
    case 'series c':
    case 'series c+':
      return 'SERIES_C';
    case 'growth':
      return 'GROWTH';
    case 'ipo':
      return 'IPO';
    default:
      return 'PRE_SEED';
  }
}

function parseNonNegativeMoney(rawValue, fieldName) {
  const num = rawValue === undefined || rawValue === null || rawValue === ''
    ? 0
    : Number(rawValue);
  if (!Number.isFinite(num) || num < 0) {
    throw new ApiError(400, `${fieldName} must be a valid non-negative number`);
  }
  return round2(num);
}

/**
 * Derives firstName and lastName for User records from account/company/email.
 */
function deriveUserNameParts({ firstName, lastName, name, companyName, email }) {
  if (firstName && String(firstName).trim()) {
    return {
      firstName: String(firstName).trim(),
      lastName: lastName ? String(lastName).trim() : '',
    };
  }

  const candidate = [name, companyName]
    .find((v) => typeof v === 'string' && v.trim().length > 0)
    ?.trim();

  if (candidate) {
    const parts = candidate.split(/\s+/).filter(Boolean);
    return {
      firstName: parts[0],
      lastName: parts.length > 1 ? parts.slice(1).join(' ') : '',
    };
  }

  const localPart = typeof email === 'string' && email.includes('@')
    ? email.split('@')[0].trim()
    : 'Founder';
  return {
    firstName: localPart || 'Founder',
    lastName: '',
  };
}

/**
 * Computes calculated baseline metrics from the 4 Financial Setup inputs.
 * @param {Object} inputs
 * @returns {{ currentCash: number, monthlyRevenue: number, monthlyExpenses: number, monthlyPayroll: number, calculatedAvailableCash: number, grossMonthlyBurn: number, calculatedMonthlyBurn: number, calculatedRunwayMonths: number|null }}
 */
export function calculateFinancialBaselineMetrics(inputs = {}) {
  const currentCash = parseNonNegativeMoney(inputs.currentCash, 'currentCash');
  const monthlyRevenue = parseNonNegativeMoney(inputs.monthlyRevenue, 'monthlyRevenue');
  const monthlyExpenses = parseNonNegativeMoney(inputs.monthlyExpenses, 'monthlyExpenses');
  const monthlyPayroll = parseNonNegativeMoney(
    inputs.monthlyPayroll !== undefined ? inputs.monthlyPayroll : inputs.payroll,
    'monthlyPayroll'
  );

  const calculatedAvailableCash = currentCash;
  const grossMonthlyBurn = round2(monthlyExpenses + monthlyPayroll);
  const calculatedMonthlyBurn = round2(Math.max(0, grossMonthlyBurn - monthlyRevenue));
  const calculatedRunwayMonths =
    calculatedMonthlyBurn > 0
      ? Math.min(
          Math.max(Number((calculatedAvailableCash / calculatedMonthlyBurn).toFixed(2)), 0),
          999.99
        )
      : null;

  return {
    currentCash,
    monthlyRevenue,
    monthlyExpenses,
    monthlyPayroll,
    calculatedAvailableCash,
    grossMonthlyBurn,
    calculatedMonthlyBurn,
    calculatedRunwayMonths,
  };
}

function formatBaselineRecord(record) {
  if (!record) return null;
  const monthlyExpenses = Number(record.monthlyExpenses ?? 0);
  const monthlyPayroll = Number(record.monthlyPayroll ?? 0);
  return {
    id: record.id,
    companyId: record.companyId,
    currentCash: Number(record.currentCash ?? 0),
    monthlyRevenue: Number(record.monthlyRevenue ?? 0),
    monthlyExpenses,
    monthlyPayroll,
    calculatedAvailableCash: Number(record.calculatedAvailableCash ?? 0),
    grossMonthlyBurn: round2(monthlyExpenses + monthlyPayroll),
    calculatedMonthlyBurn: Number(record.calculatedMonthlyBurn ?? 0),
    calculatedRunwayMonths:
      record.calculatedRunwayMonths !== null && record.calculatedRunwayMonths !== undefined
        ? Number(record.calculatedRunwayMonths)
        : null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

/**
 * CompanyService
 *
 * Handles business logic, validation, workspace onboarding, financial baseline
 * persistence, and repository orchestration for the Company entity.
 */
class CompanyService {
  _getJwtSecret() {
    return process.env.JWT_SECRET || 'supersecret';
  }

  _signToken(user, companyId) {
    return jwt.sign(
      {
        id: user.id,
        email: user.email,
        role: user.role,
        companyId: companyId ?? user.companyId ?? null,
      },
      this._getJwtSecret(),
      { expiresIn: '1d' }
    );
  }

  /**
   * Completes workspace onboarding atomically:
   * registers founder credentials (if not authenticated), creates Company,
   * computes & persists CompanyFinancialBaseline, and returns signed JWT + session metadata.
   */
  async completeOnboarding(payload = {}, authenticatedUser = null) {
    const companyInput = payload.company || payload;
    const accountInput = payload.account || payload;
    const financialInput =
      payload.financialSetup ||
      payload.financialBaseline ||
      payload.baseline ||
      payload.financials ||
      payload;

    if (!companyInput?.name || !String(companyInput.name).trim()) {
      throw new ApiError(400, 'Company name is required');
    }

    const companyName = String(companyInput.name).trim();
    const rawEmail = accountInput?.email;
    const rawPassword = accountInput?.password;
    const hasCredentials = Boolean(rawEmail && rawPassword);

    if (!authenticatedUser?.id && !hasCredentials) {
      throw new ApiError(400, 'Company email and password are required');
    }

    let normalizedEmail = null;
    if (rawEmail !== undefined && rawEmail !== null && String(rawEmail).trim() !== '') {
      normalizedEmail = String(rawEmail).trim().toLowerCase();
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(normalizedEmail)) {
        throw new ApiError(400, 'Invalid email format');
      }
    } else if (!authenticatedUser?.id) {
      throw new ApiError(400, 'Company email is required');
    }

    if (rawPassword !== undefined && rawPassword !== null && rawPassword !== '') {
      if (typeof rawPassword !== 'string' || rawPassword.length < 6) {
        throw new ApiError(400, 'Password must be at least 6 characters long');
      }
    } else if (!authenticatedUser?.id) {
      throw new ApiError(400, 'Password is required');
    }

    const baselineMetrics = calculateFinancialBaselineMetrics(financialInput);
    const { grossMonthlyBurn, ...baselineDbFields } = baselineMetrics;

    const companyData = {
      name: companyName,
      ...(companyInput.legalName ? { legalName: String(companyInput.legalName).trim() } : {}),
      ...(companyInput.industry ? { industry: String(companyInput.industry).trim() } : {}),
      ...(companyInput.website ? { website: String(companyInput.website).trim() } : {}),
      ...(companyInput.logoUrl ? { logoUrl: String(companyInput.logoUrl).trim() } : {}),
      ...(companyInput.country ? { country: String(companyInput.country).trim() } : {}),
      currency: companyInput.currency || 'USD',
      stage: normalizeStage(companyInput.stage),
      ...(companyInput.foundedAt ? { foundedAt: new Date(companyInput.foundedAt) } : {}),
    };

    const passwordHash =
      rawPassword && (!authenticatedUser?.id || normalizedEmail)
        ? await bcrypt.hash(rawPassword, 10)
        : null;

    const { company, user, baseline } = await prisma.$transaction(async (tx) => {
      const existingCompany = await tx.company.findFirst({
        where: { name: companyName },
      });
      if (existingCompany) {
        throw new ApiError(400, 'Company with this name already exists');
      }

      if (normalizedEmail && (!authenticatedUser?.id || hasCredentials)) {
        const existingUser = await tx.user.findUnique({
          where: { email: normalizedEmail },
        });
        if (existingUser) {
          throw new ApiError(409, 'An account with this email already exists');
        }
      }

      const createdCompany = await tx.company.create({ data: companyData });

      let resolvedUser;
      if (authenticatedUser?.id && !hasCredentials) {
        const currentUser = await tx.user.findUnique({
          where: { id: authenticatedUser.id },
        });
        if (!currentUser) {
          throw new ApiError(401, 'Authenticated user account not found');
        }
        resolvedUser = await tx.user.update({
          where: { id: currentUser.id },
          data: { companyId: createdCompany.id },
        });
      } else {
        const { firstName, lastName } = deriveUserNameParts({
          firstName: accountInput?.firstName,
          lastName: accountInput?.lastName,
          name: accountInput?.name,
          companyName,
          email: normalizedEmail,
        });

        resolvedUser = await tx.user.create({
          data: {
            companyId: createdCompany.id,
            email: normalizedEmail,
            passwordHash,
            firstName,
            lastName,
            role: 'FOUNDER',
          },
        });
      }

      const upsertedBaseline = await tx.companyFinancialBaseline.upsert({
        where: { companyId: createdCompany.id },
        create: {
          companyId: createdCompany.id,
          ...baselineDbFields,
        },
        update: baselineDbFields,
      });

      return {
        company: createdCompany,
        user: resolvedUser,
        baseline: upsertedBaseline,
      };
    });

    const token = this._signToken(user, company.id);
    const { passwordHash: _, ...userWithoutPassword } = user;

    return {
      company,
      baseline: {
        ...formatBaselineRecord(baseline),
        grossMonthlyBurn,
      },
      user: userWithoutPassword,
      token,
    };
  }

  async getFinancialBaseline(companyId) {
    const company = await companyRepository.findById(companyId);
    if (!company) {
      throw new ApiError(404, 'Company not found');
    }
    const baseline = await companyRepository.findFinancialBaseline(companyId);
    return formatBaselineRecord(baseline);
  }

  async upsertFinancialBaseline(companyId, inputs) {
    const company = await companyRepository.findById(companyId);
    if (!company) {
      throw new ApiError(404, 'Company not found');
    }
    const metrics = calculateFinancialBaselineMetrics(inputs);
    const { grossMonthlyBurn, ...dbFields } = metrics;
    const saved = await companyRepository.upsertFinancialBaseline(companyId, dbFields);
    return {
      ...formatBaselineRecord(saved),
      grossMonthlyBurn,
    };
  }

  /**
   * Create a new company
   * @param {Object} companyData - Data for the new company
   * @returns {Promise<Object>} The created company
   */
  async createCompany(companyData) {
    if (!companyData.name) {
      throw new Error('Company name is required');
    }

    const existingCompany = await companyRepository.findByName(companyData.name);
    if (existingCompany) {
      throw new Error('Company with this name already exists');
    }

    if (companyData.foundedAt) {
      companyData.foundedAt = new Date(companyData.foundedAt);
    }

    return await companyRepository.create(companyData);
  }

  /**
   * Get a company by ID
   * @param {string} id - The UUID of the company
   * @returns {Promise<Object>} The company object
   */
  async getCompanyById(id) {
    const company = await companyRepository.findById(id);
    if (!company) {
      throw new Error('Company not found');
    }
    return company;
  }

  /**
   * Get a company by name
   * @param {string} name - The name of the company
   * @returns {Promise<Object>} The company object
   */
  async getCompanyByName(name) {
    const company = await companyRepository.findByName(name);
    if (!company) {
      throw new Error('Company not found');
    }
    return company;
  }

  /**
   * Get all companies (or scoped to authenticated companyId when provided)
   * @returns {Promise<Array>} Array of companies
   */
  async getAllCompanies(scopedCompanyId = null) {
    if (scopedCompanyId) {
      const company = await companyRepository.findById(scopedCompanyId);
      return company ? [company] : [];
    }
    return await companyRepository.findAll();
  }

  /**
   * Update a company by ID
   * @param {string} id - The UUID of the company
   * @param {Object} updateData - Data to update
   * @returns {Promise<Object>} The updated company object
   */
  async updateCompany(id, updateData) {
    const existingCompany = await companyRepository.findById(id);
    if (!existingCompany) {
      throw new Error('Company not found');
    }

    if (updateData.name && updateData.name !== existingCompany.name) {
      const nameTaken = await companyRepository.findByName(updateData.name);
      if (nameTaken) {
        throw new Error('Company with this name already exists');
      }
    }

    return await companyRepository.update(id, updateData);
  }

  /**
   * Delete a company by ID
   * @param {string} id - The UUID of the company
   * @returns {Promise<Object>} Success confirmation object
   */
  async deleteCompany(id) {
    const existingCompany = await companyRepository.findById(id);
    if (!existingCompany) {
      throw new Error('Company not found');
    }

    await companyRepository.delete(id);

    return {
      success: true,
      message: 'Company deleted successfully',
    };
  }
}

// Export a singleton instance
export default new CompanyService();
