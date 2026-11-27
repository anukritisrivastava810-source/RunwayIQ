import { TreasuryService } from '../services/treasury.service.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { isValidUUID } from '../utils/validators.js';

const treasuryService = new TreasuryService();

export const getTreasurys = asyncHandler(async (req, res) => {
  const { skip = 0, take = 50, companyId } = req.query;
  const targetCompanyId = companyId || (req.user?.companyId ? req.user.companyId : null);

  if (companyId && req.user?.companyId && req.user.companyId !== companyId) {
    throw new ApiError(403, 'Forbidden: You do not have access to this company');
  }

  const data = targetCompanyId
    ? await treasuryService.getByCompany(targetCompanyId)
    : await treasuryService.getAllTreasurys(Number(skip), Number(take));
  res.status(200).json(new ApiResponse(200, data, 'Treasurys retrieved successfully'));
});

export const getTreasurysByCompanyId = asyncHandler(async (req, res) => {
  const { companyId } = req.params;
  if (req.user?.companyId && req.user.companyId !== companyId) {
    throw new ApiError(403, 'Forbidden: You do not have access to this company');
  }
  const data = await treasuryService.getByCompany(companyId);
  res.status(200).json(new ApiResponse(200, data, 'Company treasurys retrieved successfully'));
});

export const getTreasurySummaryByCompanyId = asyncHandler(async (req, res) => {
  const { companyId } = req.params;
  if (req.user?.companyId && req.user.companyId !== companyId) {
    throw new ApiError(403, 'Forbidden: You do not have access to this company');
  }
  const forceRefresh = req.query?.forceRefresh === 'true';
  const data = await treasuryService.getPortfolioSummary(companyId, { forceRefresh });
  res.status(200).json(new ApiResponse(200, data, 'Treasury portfolio summary retrieved successfully'));
});

export const getSafeInvestmentRecommendations = asyncHandler(async (req, res) => {
  const companyId = req.user?.companyId;
  if (!companyId) {
    throw new ApiError(403, 'Company context not found in session');
  }
  if (req.query?.companyId && req.query.companyId !== companyId) {
    throw new ApiError(403, 'Forbidden: You do not have access to this company');
  }
  const { riskProfile = 'conservative', horizonMonths = '12' } = req.query;
  const data = await treasuryService.getSafeInvestmentRecommendations(companyId, {
    riskProfile,
    horizonMonths: Number(horizonMonths),
  });
  res.status(200).json(new ApiResponse(200, data, 'Safe investment recommendations generated successfully'));
});

export const getTreasuryById = asyncHandler(async (req, res) => {
  const data = await treasuryService.getTreasuryById(req.params.id);
  if (!data) {
    throw new ApiError(404, 'Treasury investment not found');
  }
  if (req.user?.companyId && data.companyId !== req.user.companyId) {
    throw new ApiError(403, 'Forbidden: You do not have access to this treasury investment');
  }
  res.status(200).json(new ApiResponse(200, data, 'Treasury retrieved successfully'));
});

export const getTreasuryQuote = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { persist, forceRefresh, allowStale } = req.query;

  if (!isValidUUID(id)) {
    throw new ApiError(400, 'Invalid treasury investment ID format');
  }

  const options = {
    persist: persist !== 'false',
    forceRefresh: forceRefresh === 'true',
    allowStale: allowStale === 'true',
  };

  const data = await treasuryService.getInvestmentQuote(id, req.user?.companyId, options);
  res.status(200).json(new ApiResponse(200, data, 'Market quote retrieved successfully'));
});

export const createTreasury = asyncHandler(async (req, res) => {
  const companyId = req.user?.companyId || req.body?.companyId;
  if (!companyId) {
    throw new ApiError(400, 'Company ID is required');
  }
  if (req.user?.companyId && req.body?.companyId && req.user.companyId !== req.body.companyId) {
    throw new ApiError(403, 'Forbidden: You do not have access to this company');
  }
  const data = await treasuryService.createTreasury({
    ...(req.body || {}),
    companyId,
  });
  res.status(201).json(new ApiResponse(201, data, 'Treasury created successfully'));
});

export const updateTreasury = asyncHandler(async (req, res) => {
  if (req.user?.companyId) {
    const existing = await treasuryService.getTreasuryById(req.params.id);
    if (existing && existing.companyId !== req.user.companyId) {
      throw new ApiError(403, 'Forbidden: You do not have access to this treasury investment');
    }
  }
  const data = await treasuryService.updateTreasury(req.params.id, req.body);
  res.status(200).json(new ApiResponse(200, data, 'Treasury updated successfully'));
});

export const deleteTreasury = asyncHandler(async (req, res) => {
  if (req.user?.companyId) {
    const existing = await treasuryService.getTreasuryById(req.params.id);
    if (existing && existing.companyId !== req.user.companyId) {
      throw new ApiError(403, 'Forbidden: You do not have access to this treasury investment');
    }
  }
  await treasuryService.deleteTreasury(req.params.id);
  res.status(200).json(new ApiResponse(200, null, 'Treasury deleted successfully'));
});
