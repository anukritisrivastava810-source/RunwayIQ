import { AIService } from '../services/ai.service.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../middleware/asyncHandler.js';

const aiService = new AIService();

/**
 * POST /api/v1/ai/advisor
 * Returns an AI-generated (or deterministic fallback) financial advisory response.
 * companyId is ALWAYS derived from req.user (JWT). Never from body.
 */
export const getAdvisorResponse = asyncHandler(async (req, res) => {
  const companyId = req.user?.companyId;
  if (!companyId) {
    throw new ApiError(403, 'Company context not found in session. Please complete workspace setup.');
  }

  const requestedCompanyId = req.body?.companyId || req.query?.companyId;
  if (requestedCompanyId && requestedCompanyId !== companyId) {
    throw new ApiError(403, 'Unauthorized cross-company access');
  }

  const { message = '', conversationHistory = [] } = req.body;

  const result = await aiService.getAdvisorResponse(
    companyId,
    typeof message === 'string' ? message : '',
    Array.isArray(conversationHistory) ? conversationHistory : [],
  );

  return res.status(200).json(new ApiResponse(200, result, 'AI advisor response generated'));
});

/**
 * GET /api/v1/ai/insights
 * Returns metric-grounded quick financial insights without a user message.
 * Useful for the AI Advisor screen initial load.
 */
export const getQuickInsights = asyncHandler(async (req, res) => {
  const companyId = req.user?.companyId;
  if (!companyId) {
    throw new ApiError(403, 'Company context not found in session. Please complete workspace setup.');
  }

  const requestedCompanyId = req.query?.companyId;
  if (requestedCompanyId && requestedCompanyId !== companyId) {
    throw new ApiError(403, 'Unauthorized cross-company access');
  }

  const result = await aiService.getAdvisorResponse(companyId, '', []);
  return res.status(200).json(new ApiResponse(200, result, 'Quick financial insights generated'));
});
