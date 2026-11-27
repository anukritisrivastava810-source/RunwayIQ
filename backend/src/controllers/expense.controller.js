import { ExpenseService } from '../services/expense.service.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../middleware/asyncHandler.js';

const expenseService = new ExpenseService();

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
  if (req.user?.companyId && req.body?.companyId && req.user.companyId !== req.body.companyId) {
    throw new ApiError(403, 'Forbidden: You do not have access to this company');
  }
  const data = await expenseService.createExpense(req.body);
  res.status(201).json(new ApiResponse(201, data, 'Expense created successfully'));
});

export const updateExpense = asyncHandler(async (req, res) => {
  if (req.user?.companyId) {
    const existing = await expenseService.getExpenseById(req.params.id);
    if (existing && existing.companyId !== req.user.companyId) {
      throw new ApiError(403, 'Forbidden: You do not have access to this expense');
    }
  }
  const data = await expenseService.updateExpense(req.params.id, req.body);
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
