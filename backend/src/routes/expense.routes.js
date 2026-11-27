import { Router } from 'express';
import { getExpenses, getExpensesByCompanyId, getExpenseById, createExpense, updateExpense, deleteExpense } from '../controllers/expense.controller.js';
import { extractUser } from '../middleware/auth.middleware.js';

const router = Router();

// Automatically populate req.user if a Bearer token is present
router.use(extractUser);

router.get('/', getExpenses);
router.get('/company/:companyId', getExpensesByCompanyId);
router.get('/:id', getExpenseById);
router.post('/', createExpense);
router.put('/:id', updateExpense);
router.delete('/:id', deleteExpense);

export default router;
