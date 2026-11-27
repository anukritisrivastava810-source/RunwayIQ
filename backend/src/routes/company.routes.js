import { Router } from 'express';
import companyController from '../controllers/company.controller.js';
import { authenticateUser } from '../middleware/auth.middleware.js';

const router = Router();

router.post('/onboarding', companyController.completeOnboarding);
router.post('/', companyController.createCompany);
router.get('/', companyController.getAllCompanies);
router.get('/name/:name', companyController.getCompanyByName);
router.get('/:id/financial-baseline', authenticateUser, companyController.getFinancialBaseline);
router.put('/:id/financial-baseline', authenticateUser, companyController.upsertFinancialBaseline);
router.get('/:id', companyController.getCompanyById);
router.put('/:id', companyController.updateCompany);
router.delete('/:id', companyController.deleteCompany);

export default router;
