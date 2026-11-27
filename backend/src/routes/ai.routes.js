import { Router } from 'express';
import { getAdvisorResponse, getQuickInsights } from '../controllers/ai.controller.js';
import { advisorQuerySchema } from '../validations/ai.validation.js';
import { validateRequest } from '../middleware/validateRequest.js';

const router = Router();

router.post('/advisor', validateRequest(advisorQuerySchema), getAdvisorResponse);
router.get('/insights', getQuickInsights);

export default router;
