import { ExpenseService } from '../services/expense.service.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../middleware/asyncHandler.js';

const expenseService = new ExpenseService();

const VALID_CATEGORIES = [
  'PAYROLL',
  'CLOUD',
  'MARKETING',
  'OFFICE_RENT',
  'UTILITIES',
  'LEGAL',
  'SOFTWARE',
  'TRAVEL',
  'HARDWARE',
  'OTHER',
];

const VALID_RECURRENCES = ['ONE_TIME', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY'];
const VALID_CURRENCIES = ['USD', 'INR', 'EUR', 'GBP', 'SGD', 'AED'];

export function normalizeExpenseCategory(raw) {
  if (!raw) return 'OTHER';
  const s = String(raw).trim().toUpperCase().replace(/[\s\-&]+/g, '_');
  if (VALID_CATEGORIES.includes(s)) return s;
  if (s === 'OFFICE' || s === 'RENT') return 'OFFICE_RENT';
  if (s.includes('CLOUD')) return 'CLOUD';
  if (s.includes('MARKET')) return 'MARKETING';
  if (s.includes('LEGAL') || s.includes('PROFESSIONAL')) return 'LEGAL';
  if (s.includes('SOFTWARE') || s.includes('LICENSE')) return 'SOFTWARE';
  if (s.includes('TRAVEL') || s.includes('MEAL')) return 'TRAVEL';
  if (s.includes('HARDWARE')) return 'HARDWARE';
  if (s.includes('UTILITY') || s.includes('UTILITIES')) return 'UTILITIES';
  if (s.includes('PAYROLL') || s.includes('SALARY')) return 'PAYROLL';
  return 'OTHER';
}

export function normalizeExpenseRecurrence(raw) {
  if (!raw) return 'MONTHLY';
  const s = String(raw).trim().toUpperCase().replace(/[\s\-]+/g, '_');
  if (s === 'ONE_TIME' || s === 'ONETIME') return 'ONE_TIME';
  if (s === 'WEEKLY') return 'WEEKLY';
  if (s === 'MONTHLY') return 'MONTHLY';
  if (s === 'QUARTERLY') return 'QUARTERLY';
  if (s === 'YEARLY' || s === 'ANNUAL' || s === 'ANNUALLY') return 'YEARLY';
  return 'MONTHLY';
}

export function normalizeExpenseCurrency(raw) {
  if (!raw) return 'USD';
  const s = String(raw).trim().toUpperCase();
  return VALID_CURRENCIES.includes(s) ? s : 'USD';
}

export const getExpenses = asyncHandler(async (req, res) => {
  const { skip = 0, take = 50, companyId } = req.query;
  const targetCompanyId = companyId || (req.user?.companyId ? req.user.companyId : null);

  if (companyId && req.user?.companyId && req.user.companyId !== companyId) {
    throw new ApiError(403, 'Forbidden: You do not have access to this company');
  }

  const data = targetCompanyId
    ? await expenseService.getByCompany(targetCompanyId)
    : await expenseService.getAllExpenses(Number(skip), Number(take));
  res.status(200).json(new ApiResponse(200, data, 'Expenses retrieved successfully'));
});

export const getExpensesByCompanyId = asyncHandler(async (req, res) => {
  const { companyId } = req.params;
  if (req.user?.companyId && req.user.companyId !== companyId) {
    throw new ApiError(403, 'Forbidden: You do not have access to this company');
  }
  const data = await expenseService.getByCompany(companyId);
  res.status(200).json(new ApiResponse(200, data, 'Company expenses retrieved successfully'));
});

export const getExpenseById = asyncHandler(async (req, res) => {
  const data = await expenseService.getExpenseById(req.params.id);
  if (!data) {
    throw new ApiError(404, 'Expense not found');
  }
  if (req.user?.companyId && data.companyId !== req.user.companyId) {
    throw new ApiError(403, 'Forbidden: You do not have access to this expense');
  }
  res.status(200).json(new ApiResponse(200, data, 'Expense retrieved successfully'));
});

export const createExpense = asyncHandler(async (req, res) => {
  const companyId = req.user?.companyId || req.body?.companyId;
  if (!companyId) {
    throw new ApiError(400, 'Company ID is required');
  }

  if (req.user?.companyId && req.body?.companyId && req.user.companyId !== req.body.companyId) {
    throw new ApiError(403, 'Forbidden: You do not have access to this company');
  }

  const { title, amount, date, expenseDate, category, recurrence, currency, vendor, notes, description, departmentId, receiptUrl, isPaid } = req.body || {};

  if (!title || typeof title !== 'string' || !title.trim()) {
    throw new ApiError(400, 'Expense title is required');
  }

  const numAmount = Number(amount);
  if (isNaN(numAmount) || numAmount <= 0) {
    throw new ApiError(400, 'Amount is required and must be a positive number');
  }

  const rawDate = expenseDate || date;
  let parsedDate = new Date();
  if (rawDate !== undefined && rawDate !== null && rawDate !== '') {
    parsedDate = new Date(rawDate);
    if (isNaN(parsedDate.getTime())) {
      throw new ApiError(400, 'Invalid expense date');
    }
  }

  const normalizedCategory = normalizeExpenseCategory(category);
  const normalizedRecurrence = normalizeExpenseRecurrence(recurrence);
  const normalizedCurrency = normalizeExpenseCurrency(currency);

  const cleanPayload = {
    companyId,
    title: title.trim(),
    amount: numAmount,
    expenseDate: parsedDate,
    category: normalizedCategory,
    recurrence: normalizedRecurrence,
    currency: normalizedCurrency,
    description: (description || notes || '').trim() || null,
    vendor: (vendor || '').trim() || null,
    departmentId: departmentId || null,
    receiptUrl: receiptUrl || null,
    isPaid: Boolean(isPaid),
  };

  const data = await expenseService.createExpense(cleanPayload);
  res.status(201).json(new ApiResponse(201, data, 'Expense created successfully'));
});

export const updateExpense = asyncHandler(async (req, res) => {
  if (req.user?.companyId) {
    const existing = await expenseService.getExpenseById(req.params.id);
    if (existing && existing.companyId !== req.user.companyId) {
      throw new ApiError(403, 'Forbidden: You do not have access to this expense');
    }
  }

  const updateData = {};
  const { title, amount, date, expenseDate, category, recurrence, currency, vendor, notes, description, departmentId, receiptUrl, isPaid } = req.body || {};

  if (title !== undefined) {
    if (!title || typeof title !== 'string' || !title.trim()) {
      throw new ApiError(400, 'Expense title cannot be empty');
    }
    updateData.title = title.trim();
  }

  if (amount !== undefined) {
    const numAmount = Number(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      throw new ApiError(400, 'Amount must be a positive number');
    }
    updateData.amount = numAmount;
  }

  const rawDate = expenseDate || date;
  if (rawDate !== undefined && rawDate !== null && rawDate !== '') {
    const parsedDate = new Date(rawDate);
    if (isNaN(parsedDate.getTime())) {
      throw new ApiError(400, 'Invalid expense date');
    }
    updateData.expenseDate = parsedDate;
  }

  if (category !== undefined) updateData.category = normalizeExpenseCategory(category);
  if (recurrence !== undefined) updateData.recurrence = normalizeExpenseRecurrence(recurrence);
  if (currency !== undefined) updateData.currency = normalizeExpenseCurrency(currency);
  if (description !== undefined || notes !== undefined) {
    updateData.description = (description || notes || '').trim() || null;
  }
  if (vendor !== undefined) updateData.vendor = (vendor || '').trim() || null;
  if (departmentId !== undefined) updateData.departmentId = departmentId || null;
  if (receiptUrl !== undefined) updateData.receiptUrl = receiptUrl || null;
  if (isPaid !== undefined) updateData.isPaid = Boolean(isPaid);

  const data = await expenseService.updateExpense(req.params.id, updateData);
  res.status(200).json(new ApiResponse(200, data, 'Expense updated successfully'));
});

export const deleteExpense = asyncHandler(async (req, res) => {
  if (req.user?.companyId) {
    const existing = await expenseService.getExpenseById(req.params.id);
    if (existing && existing.companyId !== req.user.companyId) {
      throw new ApiError(403, 'Forbidden: You do not have access to this expense');
    }
  }
  await expenseService.deleteExpense(req.params.id);
  res.status(200).json(new ApiResponse(200, null, 'Expense deleted successfully'));
});
