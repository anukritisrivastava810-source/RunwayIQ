import { DashboardService } from '../services/dashboard.service.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../middleware/asyncHandler.js';

const dashboardService = new DashboardService();

export const getDashboard = asyncHandler(async (req, res) => {
  const companyId = req.params?.companyId || req.query?.companyId || req.user?.companyId;
  if (!companyId) {
    throw new ApiError(400, 'Company ID is required');
  }
  if (req.user?.companyId && req.user.companyId !== companyId) {
    throw new ApiError(403, 'Forbidden: You do not have access to this company');
  }
  const data = await dashboardService.getDashboard(companyId);
  res.status(200).json(new ApiResponse(200, data, 'Dashboard retrieved successfully'));
});

export const getSummary = asyncHandler(async (req, res) => {
  const data = await dashboardService.getFundingSummary(req.user.companyId);
  res.status(200).json(new ApiResponse(200, data, 'Summary retrieved successfully'));
});

export const getRunway = asyncHandler(async (req, res) => {
  const data = await dashboardService.getRunway(req.user.companyId);
  res.status(200).json(new ApiResponse(200, { runway: data }, 'Runway retrieved successfully'));
});

export const getBurnRate = asyncHandler(async (req, res) => {
  const data = await dashboardService.getBurnRate(req.user.companyId);
  res.status(200).json(new ApiResponse(200, { burnRate: data }, 'Burn rate retrieved successfully'));
});

export const getPayroll = asyncHandler(async (req, res) => {
  res.status(200).json(new ApiResponse(200, {}, 'Payroll retrieved successfully'));
});

export const getBurnTrend = asyncHandler(async (req, res) => {
  const { companyId } = req.params;
  if (req.user?.companyId && req.user.companyId !== companyId) {
    throw new ApiError(403, 'Forbidden: You do not have access to this company');
  }
  const months = parseInt(req.query.months, 10) || 6;
  const data = await dashboardService.getBurnTrend(companyId, months);
  res.status(200).json(new ApiResponse(200, data, 'Burn trend retrieved successfully'));
});
