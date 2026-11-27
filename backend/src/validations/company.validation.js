import { z } from 'zod';

export const createCompanySchema = z.object({
  companyId: z.string().uuid().optional(),
});

export const financialBaselineSchema = z.object({
  currentCash: z.coerce.number().min(0, 'Current cash must be 0 or greater').default(0),
  monthlyRevenue: z.coerce.number().min(0, 'Monthly revenue must be 0 or greater').default(0),
  monthlyExpenses: z.coerce.number().min(0, 'Monthly expenses must be 0 or greater').default(0),
  monthlyPayroll: z.coerce.number().min(0, 'Monthly payroll must be 0 or greater').default(0),
});

export const completeOnboardingSchema = z.object({
  company: z.object({
    name: z.string().min(1, 'Company name is required'),
    legalName: z.string().optional().nullable(),
    industry: z.string().optional().nullable(),
    website: z.string().optional().nullable(),
    logoUrl: z.string().optional().nullable(),
    country: z.string().optional().nullable(),
    currency: z.enum(['USD', 'INR', 'EUR', 'GBP', 'SGD', 'AED']).default('USD'),
    stage: z.string().optional(),
    foundedAt: z.any().optional(),
  }),
  account: z.object({
    email: z.string().email('Invalid email format').optional(),
    password: z.string().min(6, 'Password must be at least 6 characters long').optional(),
    name: z.string().optional(),
    firstName: z.string().optional(),
    lastName: z.string().optional(),
  }).optional(),
  financialSetup: financialBaselineSchema.optional(),
});
