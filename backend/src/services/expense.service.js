import { ExpenseRepository } from '../repositories/expense.repository.js';

const repository = new ExpenseRepository();

const ALLOWED_FIELDS = [
  'companyId',
  'departmentId',
  'title',
  'description',
  'category',
  'amount',
  'currency',
  'recurrence',
  'expenseDate',
  'receiptUrl',
  'vendor',
  'isPaid',
];

function sanitizeExpenseData(data) {
  const clean = {};
  for (const key of ALLOWED_FIELDS) {
    if (data[key] !== undefined) {
      clean[key] = data[key];
    }
  }
  return clean;
}

export class ExpenseService {
  async createExpense(data) {
    const cleanData = sanitizeExpenseData(data);
    return await repository.create(cleanData);
  }

  async getExpenseById(id) {
    return await repository.findById(id);
  }

  async getAllExpenses(skip, take) {
    return await repository.findAll(skip, take);
  }

  async updateExpense(id, data) {
    const updateData = sanitizeExpenseData(data);
    delete updateData.id;
    delete updateData.companyId;
    return await repository.update(id, updateData);
  }

  async deleteExpense(id) {
    return await repository.delete(id);
  }

  async getByCompany(companyId) {
    return await repository.findByCompany(companyId);
  }
}
