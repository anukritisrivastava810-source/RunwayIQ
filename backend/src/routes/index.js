import { Router } from 'express';
import authRoutes from './auth.routes.js';
import companyRoutes from './company.routes.js';
import dashboardRoutes from './dashboard.routes.js';
import employeeRoutes from './employee.routes.js';
import departmentRoutes from './department.routes.js';
import expenseRoutes from './expense.routes.js';
import investorRoutes from './investor.routes.js';
import fundingRoutes from './funding.routes.js';
import treasuryRoutes from './treasury.routes.js';
import scenarioRoutes from './scenario.routes.js';
import aiRoutes from './ai.routes.js';
import { authenticateUser } from '../middleware/auth.middleware.js';

const router = Router();

router.use('/auth', authRoutes);
router.use('/company', companyRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/employees', employeeRoutes);
router.use('/employee', employeeRoutes);
router.use('/departments', departmentRoutes);
router.use('/expenses', expenseRoutes);
router.use('/investor', investorRoutes);
router.use('/investors', investorRoutes);
router.use('/funding', fundingRoutes);
router.use('/treasury', treasuryRoutes);
router.use('/scenarios', scenarioRoutes);
router.use('/ai', authenticateUser, aiRoutes);

export default router;
