import { TreasuryRepository } from '../repositories/treasury.repository.js';
import { marketDataService } from './marketData.service.js';
import { AIService } from './ai.service.js';
import { DashboardService } from './dashboard.service.js';
import { ApiError } from '../utils/ApiError.js';
import { CONSTANTS } from '../config/constants.js';
import prisma from '../config/prisma.js';

const defaultRepository = new TreasuryRepository();
const VALID_RISK_PROFILES = ['ultra_safe', 'conservative', 'balanced'];
const VALID_HORIZONS = [3, 6, 12];
const VALID_ASSET_TYPES = ['STOCK', 'ETF', 'MUTUAL_FUND', 'BOND', 'CRYPTO', 'CASH', 'FIXED_DEPOSIT'];
const VALID_CURRENCIES = ['USD', 'INR', 'EUR', 'GBP', 'SGD', 'AED'];
const RECOMMENDATION_DISCLAIMER =
  'For educational and treasury planning purposes only. Not licensed financial, tax, or investment advice. Market prices may be delayed/cached and historical performance does not guarantee future returns.';

export function normalizeAssetType(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return null;
  }
  const cleaned = String(raw)
    .trim()
    .toUpperCase()
    .replace(/[\s\-/&]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');

  if (VALID_ASSET_TYPES.includes(cleaned)) {
    return cleaned;
  }
  if (
    cleaned === 'BONDS_T_BILLS' ||
    cleaned === 'BONDS' ||
    cleaned === 'T_BILLS' ||
    cleaned === 'TBILLS' ||
    cleaned === 'TBILL' ||
    cleaned === 'TREASURY_BILLS' ||
    cleaned === 'TREASURY_BILL'
  ) {
    return 'BOND';
  }
  if (
    cleaned === 'STOCKS_ETFS' ||
    cleaned === 'STOCKS' ||
    cleaned === 'EQUITY' ||
    cleaned === 'EQUITIES'
  ) {
    return 'STOCK';
  }
  if (cleaned === 'ETFS' || cleaned === 'EXCHANGE_TRADED_FUND') {
    return 'ETF';
  }
  if (
    cleaned === 'CASH_MONEY_MARKET' ||
    cleaned === 'CASH_RESERVE' ||
    cleaned === 'MONEY_MARKET' ||
    cleaned === 'OTHER'
  ) {
    return 'CASH';
  }
  if (
    cleaned === 'FIXED_DEPOSITS' ||
    cleaned === 'FD' ||
    cleaned === 'CD' ||
    cleaned === 'TERM_DEPOSIT' ||
    cleaned === 'CERTIFICATES_OF_DEPOSIT'
  ) {
    return 'FIXED_DEPOSIT';
  }
  if (
    cleaned === 'MUTUAL_FUNDS' ||
    cleaned === 'INDEX_FUND' ||
    cleaned === 'INDEX_FUNDS'
  ) {
    return 'MUTUAL_FUND';
  }
  if (cleaned === 'CRYPTOCURRENCY' || cleaned === 'CRYPTO_ASSETS') {
    return 'CRYPTO';
  }
  throw new ApiError(
    400,
    `Unsupported assetType '${raw}'. Allowed types: ${VALID_ASSET_TYPES.join(', ')}`,
  );
}

export function normalizeTreasuryCurrency(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return 'USD';
  }
  const upper = String(raw).trim().toUpperCase();
  if (!VALID_CURRENCIES.includes(upper)) {
    throw new ApiError(
      400,
      `Unsupported currency '${raw}'. Supported currencies: ${VALID_CURRENCIES.join(', ')}`,
    );
  }
  return upper;
}

export function parseTreasuryDate(raw, fieldName, { defaultNow = false } = {}) {
  if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) {
    return defaultNow ? new Date() : null;
  }
  if (raw instanceof Date) {
    if (isNaN(raw.getTime())) {
      throw new ApiError(400, `Invalid ${fieldName}`);
    }
    return raw;
  }
  const str = String(raw).trim();
  const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]);
    const day = Number(ymdMatch[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      isNaN(date.getTime()) ||
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      throw new ApiError(400, `Invalid ${fieldName}: '${str}' is not a valid date`);
    }
    return date;
  }
  const parsed = new Date(str);
  if (isNaN(parsed.getTime())) {
    throw new ApiError(400, `Invalid ${fieldName}: '${str}'`);
  }
  return parsed;
}

function parseOptionalNumeric(raw, fieldName) {
  if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) {
    return null;
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    throw new ApiError(400, `${fieldName} must be a valid number`);
  }
  return num;
}

function normalizeNotesAndCustodian(rawNotesInput, rawCustodianInput) {
  const notes = typeof rawNotesInput === 'string' ? rawNotesInput.trim() : '';
  const custodian = typeof rawCustodianInput === 'string' ? rawCustodianInput.trim() : '';
  if (notes && custodian) {
    return `${notes} (Custodian: ${custodian})`;
  }
  if (notes) return notes;
  if (custodian) return `Custodian: ${custodian}`;
  return null;
}

export function sanitizeTreasuryPayload(raw = {}, { isUpdate = false } = {}) {
  if (!isUpdate) {
    const companyId = typeof raw.companyId === 'string' ? raw.companyId.trim() : '';
    if (!companyId) {
      throw new ApiError(400, 'Company ID is required');
    }

    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (!name) {
      throw new ApiError(400, 'Investment name is required');
    }

    const assetType = normalizeAssetType(raw.assetType);
    if (!assetType) {
      throw new ApiError(400, 'Asset type is required');
    }

    const rawTicker = raw.ticker ?? raw.symbol;
    const ticker =
      typeof rawTicker === 'string' && rawTicker.trim()
        ? rawTicker.trim().toUpperCase()
        : null;

    const units = parseOptionalNumeric(raw.units ?? raw.quantity, 'Units');
    let purchasePrice = parseOptionalNumeric(raw.purchasePrice ?? raw.price, 'Purchase price');
    if (purchasePrice !== null && purchasePrice < 0) {
      throw new ApiError(400, 'Purchase price per unit must be non-negative');
    }

    let totalInvested = parseOptionalNumeric(raw.totalInvested ?? raw.amount, 'Total invested');
    if (totalInvested === null && units !== null && units > 0 && purchasePrice !== null && purchasePrice >= 0) {
      totalInvested = Number((units * purchasePrice).toFixed(2));
    }

    const isMarketAsset = ['STOCK', 'ETF', 'MUTUAL_FUND', 'CRYPTO'].includes(assetType);
    if (isMarketAsset) {
      if (!ticker) {
        throw new ApiError(400, 'Ticker symbol is required for market-priced investments');
      }
      if (units === null || units <= 0) {
        throw new ApiError(400, 'Quantity/units must be greater than 0 for market-priced investments');
      }
    }

    if (totalInvested === null || totalInvested <= 0) {
      throw new ApiError(400, 'Total invested is required and must be greater than 0');
    }

    if (purchasePrice === null) {
      purchasePrice =
        units !== null && units > 0
          ? Number((totalInvested / units).toFixed(2))
          : totalInvested;
    }

    const currentPrice = parseOptionalNumeric(raw.currentPrice, 'Current price');
    const parsedCurrentValue = parseOptionalNumeric(raw.currentValue, 'Current value');
    const currentValue = parsedCurrentValue !== null ? parsedCurrentValue : totalInvested;

    const rawYield = raw.interestRate ?? raw.expectedYield ?? raw.apy ?? raw.yieldPercent;
    let interestRate = parseOptionalNumeric(rawYield, 'Expected yield / interest rate');
    if (interestRate !== null) {
      if (interestRate < 0 || interestRate > 100) {
        throw new ApiError(400, 'Expected yield / interest rate must be between 0 and 100');
      }
      interestRate =
        interestRate > 1
          ? Number((interestRate / 100).toFixed(4))
          : Number(interestRate.toFixed(4));
    }

    const currency = normalizeTreasuryCurrency(raw.currency);
    const investmentDate = parseTreasuryDate(raw.investmentDate, 'investment date', { defaultNow: true });
    const maturityDate = parseTreasuryDate(raw.maturityDate, 'maturity date', { defaultNow: false });
    const notes = normalizeNotesAndCustodian(raw.notes, raw.custodian);

    return {
      companyId,
      assetType,
      name,
      ticker,
      units,
      purchasePrice,
      currentPrice,
      totalInvested,
      currentValue,
      currency,
      investmentDate,
      maturityDate,
      interestRate,
      notes,
    };
  }

  // Partial / full update sanitization — whitelist valid columns only and strip id
  const updateData = {};

  if (raw.assetType !== undefined) {
    const assetType = normalizeAssetType(raw.assetType);
    if (!assetType) {
      throw new ApiError(400, 'Asset type cannot be empty');
    }
    updateData.assetType = assetType;
  }

  if (raw.name !== undefined) {
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (!name) {
      throw new ApiError(400, 'Investment name cannot be empty');
    }
    updateData.name = name;
  }

  if (raw.ticker !== undefined || raw.symbol !== undefined) {
    const rawTicker = raw.ticker ?? raw.symbol;
    updateData.ticker =
      typeof rawTicker === 'string' && rawTicker.trim()
        ? rawTicker.trim().toUpperCase()
        : null;
  }

  if (raw.units !== undefined || raw.quantity !== undefined) {
    updateData.units = parseOptionalNumeric(raw.units ?? raw.quantity, 'Units');
  }

  if (raw.purchasePrice !== undefined || raw.price !== undefined) {
    const purchasePrice = parseOptionalNumeric(raw.purchasePrice ?? raw.price, 'Purchase price');
    if (purchasePrice !== null && purchasePrice < 0) {
      throw new ApiError(400, 'Purchase price per unit must be non-negative');
    }
    if (purchasePrice !== null) {
      updateData.purchasePrice = purchasePrice;
    }
  }

  if (raw.totalInvested !== undefined || raw.amount !== undefined) {
    const totalInvested = parseOptionalNumeric(raw.totalInvested ?? raw.amount, 'Total invested');
    if (totalInvested !== null && totalInvested <= 0) {
      throw new ApiError(400, 'Total invested must be greater than 0');
    }
    if (totalInvested !== null) {
      updateData.totalInvested = totalInvested;
    }
  }

  if (raw.currentPrice !== undefined) {
    updateData.currentPrice = parseOptionalNumeric(raw.currentPrice, 'Current price');
  }

  if (raw.currentValue !== undefined) {
    updateData.currentValue = parseOptionalNumeric(raw.currentValue, 'Current value');
  }

  if (raw.currency !== undefined) {
    updateData.currency = normalizeTreasuryCurrency(raw.currency);
  }

  if (raw.investmentDate !== undefined) {
    updateData.investmentDate = parseTreasuryDate(raw.investmentDate, 'investment date', { defaultNow: true });
  }

  if (raw.maturityDate !== undefined) {
    updateData.maturityDate = parseTreasuryDate(raw.maturityDate, 'maturity date', { defaultNow: false });
  }

  if (
    raw.interestRate !== undefined ||
    raw.expectedYield !== undefined ||
    raw.apy !== undefined ||
    raw.yieldPercent !== undefined
  ) {
    const rawYield = raw.interestRate ?? raw.expectedYield ?? raw.apy ?? raw.yieldPercent;
    let interestRate = parseOptionalNumeric(rawYield, 'Expected yield / interest rate');
    if (interestRate !== null) {
      if (interestRate < 0 || interestRate > 100) {
        throw new ApiError(400, 'Expected yield / interest rate must be between 0 and 100');
      }
      interestRate =
        interestRate > 1
          ? Number((interestRate / 100).toFixed(4))
          : Number(interestRate.toFixed(4));
    }
    updateData.interestRate = interestRate;
  }

  if (raw.notes !== undefined || raw.custodian !== undefined) {
    updateData.notes = normalizeNotesAndCustodian(raw.notes, raw.custodian);
  }

  return updateData;
}

export class TreasuryService {
  constructor(
    marketData = marketDataService,
    repository = defaultRepository,
    aiService = new AIService(),
    dashboardService = new DashboardService(),
  ) {
    this.marketDataService = marketData;
    this.repository = repository;
    this.aiService = aiService;
    this.dashboardService = dashboardService;
  }

  async createTreasury(data) {
    const cleanData = sanitizeTreasuryPayload(data, { isUpdate: false });
    return await this.repository.create(cleanData);
  }

  async getTreasuryById(id) {
    return await this.repository.findById(id);
  }

  async getAllTreasurys(skip, take) {
    return await this.repository.findAll(skip, take);
  }

  async updateTreasury(id, data) {
    const cleanData = sanitizeTreasuryPayload(data, { isUpdate: true });
    if (cleanData.assetType) {
      const isMarketAsset = ['STOCK', 'ETF', 'MUTUAL_FUND', 'CRYPTO'].includes(cleanData.assetType);
      if (isMarketAsset) {
        if (cleanData.ticker !== undefined && (!cleanData.ticker || !cleanData.ticker.trim())) {
          throw new ApiError(400, 'Ticker symbol is required for market-priced investments');
        }
        if (cleanData.units !== undefined && (cleanData.units == null || Number(cleanData.units) <= 0)) {
          throw new ApiError(400, 'Quantity/units must be greater than 0 for market-priced investments');
        }
      }
    }
    return await this.repository.update(id, cleanData);
  }

  async deleteTreasury(id) {
    return await this.repository.delete(id);
  }

  async getByCompany(companyId) {
    return await this.repository.findByCompany(companyId);
  }

  _round2(value) {
    return Math.round(Number(value) * 100) / 100;
  }

  async _resolveFxConversion(fromCurrency, toCurrency, options = {}) {
    const from = String(fromCurrency || toCurrency || 'USD').trim().toUpperCase();
    const to = String(toCurrency || from || 'USD').trim().toUpperCase();

    if (from === to) {
      return {
        fxRate: 1.0,
        fxStatus: 'IDENTITY',
        fxRetrievedAt: null,
        fxError: null,
      };
    }

    if (typeof this.marketDataService?.getExchangeRate !== 'function') {
      return {
        fxRate: null,
        fxStatus: 'UNAVAILABLE',
        fxRetrievedAt: null,
        fxError: 'FX exchange rate service is not available',
      };
    }

    try {
      const fxPromise = this.marketDataService.getExchangeRate(from, to, {
        forceRefresh: Boolean(options.forceRefresh),
        allowStale: options.allowStale !== false,
      });

      let fx;
      if (options.fxTimeoutMs && options.fxTimeoutMs > 0) {
        let timerId;
        try {
          const timeoutPromise = new Promise((_, reject) => {
            timerId = setTimeout(
              () => reject(new Error(`FX lookup timed out after ${options.fxTimeoutMs}ms`)),
              options.fxTimeoutMs,
            );
          });
          fx = await Promise.race([fxPromise, timeoutPromise]);
        } finally {
          if (timerId) clearTimeout(timerId);
        }
      } else {
        fx = await fxPromise;
      }

      return {
        fxRate: fx.rate,
        fxStatus: fx.isStale ? 'STALE' : (fx.cached ? 'CACHED' : 'LIVE'),
        fxRetrievedAt: fx.retrievedAt || null,
        fxError: null,
      };
    } catch (err) {
      // Fall back immediately to any cached/stale entry in MarketDataService if available
      if (
        options.allowStale !== false &&
        typeof this.marketDataService?.getFxCacheKey === 'function' &&
        this.marketDataService?.cache instanceof Map
      ) {
        try {
          const cacheKey = this.marketDataService.getFxCacheKey(from, to);
          const cached = this.marketDataService.cache.get(cacheKey);
          if (cached && cached.rate != null) {
            return {
              fxRate: cached.rate,
              fxStatus: 'STALE',
              fxRetrievedAt: cached.retrievedAt || null,
              fxError: null,
            };
          }
        } catch (_) {
          // Ignore cache inspection failure
        }
      }

      return {
        fxRate: null,
        fxStatus: 'UNAVAILABLE',
        fxRetrievedAt: null,
        fxError: err?.message || 'FX rate unavailable',
      };
    }
  }

  async _getCompanyBaseCurrency(companyId, overrideCurrency = null) {
    if (overrideCurrency && String(overrideCurrency).trim()) {
      return String(overrideCurrency).trim().toUpperCase();
    }
    try {
      const company = await prisma.company.findUnique({
        where: { id: companyId },
        select: { currency: true },
      });
      if (company?.currency) {
        return String(company.currency).trim().toUpperCase();
      }
    } catch (_) {
      // Fallback safely when company lookup is unavailable
    }
    return null;
  }

  /**
   * Retrieves a market quote for a market-priced treasury investment
   * Safely updates currentPrice and currentValue in the database when units and currency criteria are satisfied
   * Also converts native holding valuations into the company's baseCurrency using live/cached FX rates.
   * @param {string} id Investment UUID
   * @param {string} [userCompanyId] Company ID from authenticated user for company isolation
   * @param {object} [options] { persist: boolean, forceRefresh: boolean, allowStale: boolean, baseCurrency?: string }
   */
  async getInvestmentQuote(id, userCompanyId = null, options = {}) {
    const { persist = true, forceRefresh = false, allowStale = false } = options;

    const investment = await this.repository.findById(id);
    if (!investment) {
      throw new ApiError(404, 'Treasury investment not found');
    }

    if (userCompanyId && investment.companyId !== userCompanyId) {
      throw new ApiError(403, 'Forbidden: You do not have access to this investment');
    }

    const unsupportedTypes = CONSTANTS.MARKET_DATA?.UNSUPPORTED_ASSET_TYPES || ['BOND', 'FIXED_DEPOSIT', 'CASH'];
    if (unsupportedTypes.includes(investment.assetType)) {
      throw new ApiError(
        400,
        `Asset type '${investment.assetType}' does not support live market price quotes. Only market-traded assets are supported.`
      );
    }

    if (!investment.ticker || !investment.ticker.trim()) {
      throw new ApiError(400, 'Investment does not have a ticker symbol required for market quotes');
    }

    const quote = await this.marketDataService.getPrice(investment.ticker, investment.currency, {
      forceRefresh,
      allowStale,
    });

    // Determine if we can safely calculate valuation and persist
    let canCalculateValuation = true;
    let canPersist = Boolean(persist);
    let persistenceReason = null;

    // Safety Check 1: Provider failure / stale quote check
    if (quote.isStale) {
      canPersist = false;
      persistenceReason = 'Cannot persist stale market quote resulting from provider error';
    }

    // Safety Check 2: Currency mismatch check
    if (quote.currency && investment.currency) {
      if (String(quote.currency).trim().toUpperCase() !== String(investment.currency).trim().toUpperCase()) {
        canCalculateValuation = false;
        canPersist = false;
        persistenceReason = `Currency mismatch: Quote currency (${quote.currency}) does not match investment currency (${investment.currency})`;
      }
    }

    // Safety Check 3: Quantity / Units check
    const units = investment.units != null ? Number(investment.units) : null;
    if (units === null || isNaN(units) || units <= 0) {
      canCalculateValuation = false;
      canPersist = false;
      persistenceReason = 'Missing or invalid investment units/quantity: accurate valuation cannot be calculated without assuming units';
    }

    let calculatedCurrentValue = null;

    if (canCalculateValuation && units !== null && units > 0) {
      // currentValue = currentPrice × units
      calculatedCurrentValue = Number((quote.price * units).toFixed(2));

      // Persist currentPrice and currentValue safely when persistence is permitted and enabled
      // Strict rule: NEVER overwrite totalInvested or purchasePrice!
      if (canPersist) {
        await this.repository.update(investment.id, {
          currentPrice: quote.price,
          currentValue: calculatedCurrentValue,
        });
      }
    } else if (investment.currentValue != null) {
      calculatedCurrentValue = Number(investment.currentValue);
    }

    const nativeCurrency = String(investment.currency || quote.currency || 'USD').trim().toUpperCase();
    const quoteCurrency = String(quote.currency || investment.currency || 'USD').trim().toUpperCase();
    const companyBaseCurrency = await this._getCompanyBaseCurrency(investment.companyId, options.baseCurrency);
    const baseCurrency = companyBaseCurrency || nativeCurrency;

    const nativeInvested = Number(investment.totalInvested || 0);
    const nativeCurrentValue = canCalculateValuation ? calculatedCurrentValue : null;
    const nativeUnrealizedPnl = (nativeCurrentValue != null && nativeInvested > 0)
      ? this._round2(nativeCurrentValue - nativeInvested)
      : null;

    const fx = await this._resolveFxConversion(nativeCurrency, baseCurrency, {
      forceRefresh,
      allowStale: true,
    });

    const convertedInvested = fx.fxRate != null
      ? this._round2(nativeInvested * fx.fxRate)
      : null;
    const convertedCurrentValue = (fx.fxRate != null && nativeCurrentValue != null)
      ? this._round2(nativeCurrentValue * fx.fxRate)
      : null;
    const convertedUnrealizedPnl = (convertedCurrentValue != null && convertedInvested != null)
      ? this._round2(convertedCurrentValue - convertedInvested)
      : null;

    const response = {
      investmentId: investment.id,
      companyId: investment.companyId,
      name: investment.name,
      assetType: investment.assetType,
      ticker: quote.ticker,
      price: quote.price,
      currency: quoteCurrency,
      units: units !== null ? units : null,
      currentValue: calculatedCurrentValue,
      totalInvested: nativeInvested,
      persisted: canPersist,
      retrievedAt: quote.retrievedAt,
      cached: quote.cached,
      cacheStatus: quote.cacheStatus,
      source: quote.source,
      ageSeconds: quote.ageSeconds,
      isRealTime: quote.isRealTime,
      // Dual-currency FX metadata
      baseCurrency,
      nativeInvested,
      nativeCurrentValue,
      nativeUnrealizedPnl,
      fxRate: fx.fxRate,
      convertedInvested,
      convertedCurrentValue,
      convertedUnrealizedPnl,
      fxStatus: fx.fxStatus,
      ...(fx.fxRetrievedAt && { fxRetrievedAt: fx.fxRetrievedAt }),
      ...(fx.fxError && { fxError: fx.fxError }),
    };

    if (!canPersist && persistenceReason) {
      response.persistenceReason = persistenceReason;
    }

    return response;
  }

  /**
   * Calculates comprehensive portfolio analytics in the company's baseCurrency.
   * Foreign holdings are converted using live/cached FX rates. If an FX rate is unavailable,
   * the holding is flagged as unconverted and excluded from base-currency totals.
   */
  async getPortfolioSummary(companyId, options = {}) {
    const [rawInvestments, companyBaseCurrency] = await Promise.all([
      prisma.treasuryInvestment.findMany({ where: { companyId } }),
      this._getCompanyBaseCurrency(companyId, options.baseCurrency),
    ]);
    const investments = rawInvestments || [];
    const baseCurrency = companyBaseCurrency || (investments[0]?.currency ? String(investments[0].currency).toUpperCase() : 'USD');

    // Resolve unique FX pairs concurrently rather than sequentially per holding
    const uniqueCurrencies = [
      ...new Set(
        investments.map(inv => String(inv.currency || baseCurrency).trim().toUpperCase()),
      ),
    ];
    const fxEntries = await Promise.all(
      uniqueCurrencies.map(async (curr) => [
        curr,
        await this._resolveFxConversion(curr, baseCurrency, {
          forceRefresh: Boolean(options.forceRefresh),
          allowStale: true,
          fxTimeoutMs: options.fxTimeoutMs,
        }),
      ]),
    );
    const fxByCurrency = Object.fromEntries(fxEntries);

    let portfolioValue = 0;
    let totalInvested = 0;
    let totalQuantity = 0;

    const assetDistribution = {};
    const holdings = [];
    const unconvertedHoldings = [];

    for (const inv of investments) {
      let nativeCurrentValue;
      let units = 0;
      const isMarketAsset = ['STOCK', 'ETF', 'MUTUAL_FUND', 'CRYPTO'].includes(inv.assetType);

      if (isMarketAsset) {
        if (inv.currentValue != null) {
          nativeCurrentValue = Number(inv.currentValue);
          units = inv.units != null ? Number(inv.units) : 0;
        } else if (inv.units != null && Number(inv.units) > 0) {
          units = Number(inv.units);
          const priceToUse = Number(inv.currentPrice || inv.purchasePrice);
          nativeCurrentValue = priceToUse * units;
        } else {
          // Do not assume units = 1 for market-priced investments
          nativeCurrentValue = Number(inv.totalInvested);
          units = 0;
        }
      } else {
        // CASH, BOND, FIXED_DEPOSIT maintain fixed nominal/yield valuation
        nativeCurrentValue = Number(inv.currentValue || inv.totalInvested);
        units = inv.units != null ? Number(inv.units) : 1;
      }

      const nativeInvested = Number(inv.totalInvested || 0);
      const nativeCurrency = String(inv.currency || baseCurrency).trim().toUpperCase();
      const nativeUnrealizedPnl = this._round2(nativeCurrentValue - nativeInvested);

      const fx = fxByCurrency[nativeCurrency];

      const isConverted = fx.fxRate != null;
      const convertedInvested = isConverted ? this._round2(nativeInvested * fx.fxRate) : null;
      const convertedCurrentValue = isConverted ? this._round2(nativeCurrentValue * fx.fxRate) : null;
      const convertedUnrealizedPnl = isConverted
        ? this._round2(convertedCurrentValue - convertedInvested)
        : null;

      holdings.push({
        id: inv.id,
        name: inv.name,
        assetType: inv.assetType,
        currency: nativeCurrency,
        nativeInvested: this._round2(nativeInvested),
        nativeCurrentValue: this._round2(nativeCurrentValue),
        nativeUnrealizedPnl,
        baseCurrency,
        fxRate: fx.fxRate,
        convertedInvested,
        convertedCurrentValue,
        convertedUnrealizedPnl,
        fxStatus: fx.fxStatus,
        ...(fx.fxRetrievedAt && { fxRetrievedAt: fx.fxRetrievedAt }),
        ...(fx.fxError && { fxError: fx.fxError }),
      });

      if (!isConverted) {
        unconvertedHoldings.push({
          id: inv.id,
          name: inv.name,
          assetType: inv.assetType,
          currency: nativeCurrency,
          nativeInvested: this._round2(nativeInvested),
          nativeCurrentValue: this._round2(nativeCurrentValue),
          fxStatus: 'UNAVAILABLE',
          fxError: fx.fxError || 'FX rate unavailable',
        });
        continue;
      }

      portfolioValue += convertedCurrentValue;
      totalInvested += convertedInvested;
      totalQuantity += units;

      if (!assetDistribution[inv.assetType]) {
        assetDistribution[inv.assetType] = { value: 0, invested: 0 };
      }
      assetDistribution[inv.assetType].value += convertedCurrentValue;
      assetDistribution[inv.assetType].invested += convertedInvested;
    }

    portfolioValue = this._round2(portfolioValue);
    totalInvested = this._round2(totalInvested);
    const gainLoss = this._round2(portfolioValue - totalInvested);
    const gainLossPercent = totalInvested > 0 ? (gainLoss / totalInvested) * 100 : 0;

    const investmentAllocation = Object.keys(assetDistribution).map(type => ({
      assetType: type,
      allocationPercent: portfolioValue > 0 ? (assetDistribution[type].value / portfolioValue) * 100 : 0,
      currentValue: this._round2(assetDistribution[type].value),
    }));

    return {
      baseCurrency,
      portfolioValue,
      totalInvested,
      totalQuantity,
      investmentGainLoss: gainLoss,
      investmentGainLossPercent: gainLossPercent,
      assetDistribution,
      investmentAllocation,
      unconvertedCount: unconvertedHoldings.length,
      hasUnconvertedHoldings: unconvertedHoldings.length > 0,
      unconvertedHoldings,
      holdings,
    };
  }

  /**
   * Builds deterministic risk-tier allocation templates grounded in live/reference market candidates.
   * @private
   */
  _buildDeterministicAllocation(candidates, effectiveRiskProfile, investableSurplus, horizonMonths) {
    const templateWeights = {
      ultra_safe: { SGOV: 60, BIL: 40 },
      conservative: { SGOV: 50, BND: 25, SCHD: 15, VOO: 10 },
      balanced: { SGOV: 25, BND: 20, VOO: 25, SCHD: 15, MSFT: 8, AAPL: 7 },
    }[effectiveRiskProfile] || { SGOV: 60, BIL: 40 };

    const candidateByTicker = Object.fromEntries(candidates.map(c => [c.ticker, c]));
    const selectedEntries = Object.entries(templateWeights).filter(([t]) => candidateByTicker[t]);

    const recommendations = selectedEntries.map(([ticker, pct], idx) => {
      const c = candidateByTicker[ticker];
      const allocatedAmount = this._round2((investableSurplus * pct) / 100);
      const estimatedUnits = c.livePrice > 0 && allocatedAmount > 0
        ? Number((allocatedAmount / c.livePrice).toFixed(4))
        : 0;

      const reasonMap = {
        ultra_safe: `Short-duration U.S. T-Bills (${c.estimatedYieldPercent.toFixed(2)}% yield) keep principal near par ($${c.livePrice.toFixed(2)}) with daily liquidity.`,
        conservative: c.riskTier === 'ultra_safe'
          ? `Core Treasury liquidity anchor yielding ~${c.estimatedYieldPercent.toFixed(2)}% to protect operating cash.`
          : `Diversified ${c.assetType} (${c.trailing1yReturnPercent.toFixed(1)}% 1Y trailing return) adding steady income & inflation protection.`,
        balanced: c.riskTier === 'ultra_safe'
          ? `Liquid Treasury buffer (${c.estimatedYieldPercent.toFixed(2)}% yield) balancing equity volatility.`
          : `${c.name} (${c.trailing1yReturnPercent.toFixed(1)}% 1Y return at $${c.livePrice.toFixed(2)}) for measured long-term capital appreciation.`,
      };

      return {
        ticker: c.ticker,
        name: c.name,
        assetType: c.assetType,
        riskTier: c.riskTier,
        currency: c.currency || 'USD',
        livePrice: c.livePrice,
        trailing1yReturnPercent: c.trailing1yReturnPercent,
        estimatedYieldPercent: c.estimatedYieldPercent,
        allocationPercent: pct,
        allocatedAmount,
        estimatedUnits,
        rationale: reasonMap[effectiveRiskProfile] || reasonMap.conservative,
        isLiveQuote: Boolean(c.isLiveQuote),
        _idx: idx,
      };
    });

    // Ensure rounding remainder aligns exactly with investableSurplus
    if (investableSurplus > 0 && recommendations.length > 0) {
      const currentTotal = recommendations.reduce((sum, r) => sum + r.allocatedAmount, 0);
      const diff = this._round2(investableSurplus - currentTotal);
      if (diff !== 0) {
        recommendations[0].allocatedAmount = this._round2(recommendations[0].allocatedAmount + diff);
        recommendations[0].estimatedUnits = recommendations[0].livePrice > 0
          ? Number((recommendations[0].allocatedAmount / recommendations[0].livePrice).toFixed(4))
          : 0;
      }
    }

    const cleanRecs = recommendations.map(({ _idx, ...rest }) => rest);

    // Weighted annualized rates grounded in candidate yields + trailing returns
    const annualizedYieldPercent = this._round2(
      cleanRecs.reduce((sum, r) => sum + ((r.estimatedYieldPercent * r.allocationPercent) / 100), 0),
    );
    const weightedReturnPercent = cleanRecs.reduce(
      (sum, r) => sum + ((Math.max(0, Math.min(25, r.trailing1yReturnPercent)) * r.allocationPercent) / 100),
      0,
    );
    const conservativeAnnualized = this._round2(
      Math.max(annualizedYieldPercent * 0.85, effectiveRiskProfile === 'ultra_safe' ? annualizedYieldPercent * 0.9 : weightedReturnPercent * 0.45),
    );
    const expectedAnnualized = this._round2(
      Math.max(annualizedYieldPercent, weightedReturnPercent * 0.72),
    );
    const horizonFraction = horizonMonths / 12;

    const projection = {
      investableSurplus,
      horizonMonths,
      annualizedYieldPercent,
      conservativeAnnualizedPercent: conservativeAnnualized,
      expectedAnnualizedPercent: expectedAnnualized,
      conservativeReturn: this._round2(investableSurplus * (conservativeAnnualized / 100) * horizonFraction),
      expectedReturn: this._round2(investableSurplus * (expectedAnnualized / 100) * horizonFraction),
    };

    const summaryRationale = investableSurplus <= 0
      ? 'Your available cash is fully allocated to protecting 6 months of operating runway. Build cash above the reserve threshold before investing.'
      : `Allocated $${investableSurplus.toLocaleString('en-US')} of surplus cash across ${cleanRecs.length} liquid ${effectiveRiskProfile.replace('_', '-')} instruments over a ${horizonMonths}-month horizon.`;

    return { recommendations: cleanRecs, projection, summaryRationale };
  }

  /**
   * Normalizes & validates LLM allocation JSON strictly against curated basket and runway guardrails.
   * Returns null if output is invalid so caller falls back to deterministic calculation.
   * @private
   */
  _validateLlmRecommendationOutput(llmJson, candidates, effectiveRiskProfile, investableSurplus, horizonMonths) {
    if (!llmJson || !Array.isArray(llmJson.allocations) || llmJson.allocations.length === 0) {
      return null;
    }

    const allowedCandidates = effectiveRiskProfile === 'ultra_safe'
      ? candidates.filter(c => c.riskTier === 'ultra_safe')
      : candidates;
    const candidateByTicker = Object.fromEntries(allowedCandidates.map(c => [c.ticker, c]));

    const filtered = [];
    const seen = new Set();
    for (const item of llmJson.allocations) {
      const ticker = String(item?.ticker || '').trim().toUpperCase();
      const candidate = candidateByTicker[ticker];
      const pct = Number(item?.allocationPercent);
      if (!candidate || seen.has(ticker) || !Number.isFinite(pct) || pct <= 0) {
        continue;
      }
      seen.add(ticker);
      filtered.push({ candidate, rawPct: pct, rationale: String(item?.rationale || '').trim() });
    }

    if (filtered.length === 0) return null;

    const rawSum = filtered.reduce((s, f) => s + f.rawPct, 0);
    if (rawSum <= 0) return null;

    const recommendations = filtered.map((f, idx) => {
      const pct = this._round2((f.rawPct / rawSum) * 100);
      return {
        ticker: f.candidate.ticker,
        name: f.candidate.name,
        assetType: f.candidate.assetType,
        riskTier: f.candidate.riskTier,
        currency: f.candidate.currency || 'USD',
        livePrice: f.candidate.livePrice,
        trailing1yReturnPercent: f.candidate.trailing1yReturnPercent,
        estimatedYieldPercent: f.candidate.estimatedYieldPercent,
        allocationPercent: pct,
        allocatedAmount: 0,
        estimatedUnits: 0,
        rationale: f.rationale || `${f.candidate.name} (${f.candidate.trailing1yReturnPercent}% 1Y return) sized for ${effectiveRiskProfile.replace('_', '-')} treasury balance.`,
        isLiveQuote: Boolean(f.candidate.isLiveQuote),
        _idx: idx,
      };
    });

    // Fix allocationPercent sum drift to exactly 100.00
    const pctSum = recommendations.reduce((s, r) => s + r.allocationPercent, 0);
    const pctDiff = this._round2(100 - pctSum);
    if (pctDiff !== 0) {
      recommendations[0].allocationPercent = this._round2(recommendations[0].allocationPercent + pctDiff);
    }

    let runningAmount = 0;
    for (let i = 0; i < recommendations.length; i++) {
      const r = recommendations[i];
      if (i === recommendations.length - 1 && investableSurplus > 0) {
        r.allocatedAmount = this._round2(Math.max(0, investableSurplus - runningAmount));
      } else {
        r.allocatedAmount = this._round2((investableSurplus * r.allocationPercent) / 100);
        runningAmount = this._round2(runningAmount + r.allocatedAmount);
      }
      r.estimatedUnits = r.livePrice > 0 && r.allocatedAmount > 0
        ? Number((r.allocatedAmount / r.livePrice).toFixed(4))
        : 0;
    }

    const cleanRecs = recommendations.map(({ _idx, ...rest }) => rest);

    const deterministicRef = this._buildDeterministicAllocation(
      candidates,
      effectiveRiskProfile,
      investableSurplus,
      horizonMonths,
    );

    const llmAnnualizedYield = Number(llmJson.annualizedYieldPercent);
    const annualizedYieldPercent = Number.isFinite(llmAnnualizedYield) && llmAnnualizedYield >= 0 && llmAnnualizedYield <= 25
      ? this._round2(llmAnnualizedYield)
      : deterministicRef.projection.annualizedYieldPercent;

    const horizonFraction = horizonMonths / 12;
    const llmConservativeAnnual = Number(llmJson.conservativeAnnualizedPercent);
    const llmExpectedAnnual = Number(llmJson.expectedAnnualizedPercent);
    const conservativeAnnualizedPercent = Number.isFinite(llmConservativeAnnual) && llmConservativeAnnual >= 0 && llmConservativeAnnual <= 30
      ? this._round2(llmConservativeAnnual)
      : deterministicRef.projection.conservativeAnnualizedPercent;
    const expectedAnnualizedPercent = Number.isFinite(llmExpectedAnnual) && llmExpectedAnnual >= conservativeAnnualizedPercent && llmExpectedAnnual <= 35
      ? this._round2(llmExpectedAnnual)
      : Math.max(conservativeAnnualizedPercent, deterministicRef.projection.expectedAnnualizedPercent);

    return {
      recommendations: cleanRecs,
      projection: {
        investableSurplus,
        horizonMonths,
        annualizedYieldPercent,
        conservativeAnnualizedPercent,
        expectedAnnualizedPercent,
        conservativeReturn: this._round2(investableSurplus * (conservativeAnnualizedPercent / 100) * horizonFraction),
        expectedReturn: this._round2(investableSurplus * (expectedAnnualizedPercent / 100) * horizonFraction),
      },
      summaryRationale: String(llmJson.summaryRationale || '').trim() || deterministicRef.summaryRationale,
    };
  }

  /**
   * Computes Safe Treasury & Stock/ETF Investment Recommendations combining
   * company runway safety guardrails (6-month operating cash reserve), live/cached
   * Twelve Data screener metrics, and NVIDIA NIM / configured LLM allocations.
   */
  async getSafeInvestmentRecommendations(companyId, { riskProfile = 'conservative', horizonMonths = 12 } = {}) {
    const requestedRiskProfile = String(riskProfile || 'conservative').trim().toLowerCase();
    if (!VALID_RISK_PROFILES.includes(requestedRiskProfile)) {
      throw new ApiError(400, `Invalid riskProfile '${riskProfile}'. Must be one of: ${VALID_RISK_PROFILES.join(', ')}`);
    }

    const parsedHorizon = Number(horizonMonths);
    if (!VALID_HORIZONS.includes(parsedHorizon)) {
      throw new ApiError(400, `Invalid horizonMonths '${horizonMonths}'. Must be one of: ${VALID_HORIZONS.join(', ')}`);
    }

    const [dashboard, screener] = await Promise.all([
      this.dashboardService.getDashboard(companyId),
      this.marketDataService.getSafeInvestmentCandidates(),
    ]);

    const availableCash = Math.max(0, Number(dashboard.availableCash ?? 0));
    const monthlyBurn = Math.max(0, Number(dashboard.monthlyBurn ?? 0));
    const runwayMonths = dashboard.runwayMonths ?? null;
    const baseCurrency = dashboard.treasurySummary?.baseCurrency ||
      (await this._getCompanyBaseCurrency(companyId)) ||
      'USD';

    const protectedReserve = this._round2(monthlyBurn * 6);
    const investableSurplus = this._round2(Math.max(0, availableCash - protectedReserve));
    const guardrailTriggered = runwayMonths !== null && runwayMonths < 6;
    const effectiveRiskProfile = guardrailTriggered ? 'ultra_safe' : requestedRiskProfile;

    let guardrailReason = null;
    if (guardrailTriggered) {
      guardrailReason = `Runway is ${runwayMonths} months (< 6 months). Allocations are restricted to Ultra-Safe Treasury bills to protect operating liquidity.`;
    } else if (investableSurplus <= 0) {
      guardrailReason = 'Available cash does not exceed the 6-month operating reserve. Keep 100% of cash liquid before allocating to investments.';
    }

    const candidates = screener?.candidates || [];
    let allocationResult = null;
    let analysisSource = 'deterministic';

    if (investableSurplus > 0 && candidates.length > 0) {
      const allowedCandidates = effectiveRiskProfile === 'ultra_safe'
        ? candidates.filter(c => c.riskTier === 'ultra_safe')
        : candidates;

      const systemPrompt = `You are a conservative startup treasury allocation engine for RunwayIQ.
Return ONLY valid JSON matching this exact schema (no markdown, no prose outside JSON):
{
  "allocations": [
    { "ticker": "SGOV", "allocationPercent": 50, "rationale": "Short 1-sentence reason grounded in price/yield" }
  ],
  "annualizedYieldPercent": 4.2,
  "conservativeAnnualizedPercent": 3.5,
  "expectedAnnualizedPercent": 7.5,
  "summaryRationale": "Concise 1-2 sentence portfolio rationale"
}
Rules:
- ONLY use tickers from the provided candidate list.
- allocationPercent values MUST sum to 100.
- Respect effectiveRiskProfile strictly (${effectiveRiskProfile}). If ultra_safe, ONLY pick ultra_safe tier tickers.`;

      const userPrompt = JSON.stringify({
        baseCurrency,
        investableSurplus,
        availableCash,
        monthlyBurn,
        runwayMonths,
        effectiveRiskProfile,
        horizonMonths: parsedHorizon,
        candidates: allowedCandidates.map(c => ({
          ticker: c.ticker,
          name: c.name,
          assetType: c.assetType,
          riskTier: c.riskTier,
          livePrice: c.livePrice,
          trailing1yReturnPercent: c.trailing1yReturnPercent,
          estimatedYieldPercent: c.estimatedYieldPercent,
        })),
      });

      try {
        const llmJson = await this.aiService.generateStructuredJson({
          systemPrompt,
          userPrompt,
          maxTokens: 700,
          temperature: 0.2,
        });
        const validated = this._validateLlmRecommendationOutput(
          llmJson,
          candidates,
          effectiveRiskProfile,
          investableSurplus,
          parsedHorizon,
        );
        if (validated) {
          allocationResult = validated;
          analysisSource = 'llm';
        }
      } catch (_) {
        // Fall through seamlessly to deterministic engine
      }
    }

    if (!allocationResult) {
      allocationResult = this._buildDeterministicAllocation(
        candidates,
        effectiveRiskProfile,
        investableSurplus,
        parsedHorizon,
      );
      analysisSource = 'deterministic';
    }

    const marketDataSource = screener?.source || 'REFERENCE_FALLBACK';
    const isLiveMarket = marketDataSource === 'LIVE';
    const sourceLabel = analysisSource === 'llm'
      ? (isLiveMarket ? 'Live Market + AI' : 'Market + AI')
      : 'Market + Analytical Engine';

    return {
      companyId,
      baseCurrency,
      requestedRiskProfile,
      effectiveRiskProfile,
      horizonMonths: parsedHorizon,
      guardrail: {
        availableCash,
        monthlyBurn,
        runwayMonths,
        reserveMonths: 6,
        protectedReserve,
        investableSurplus,
        guardrailTriggered,
        ...(guardrailReason ? { guardrailReason } : {}),
      },
      projection: allocationResult.projection,
      recommendations: allocationResult.recommendations,
      summaryRationale: allocationResult.summaryRationale,
      analysisSource,
      marketDataSource,
      sourceLabel,
      disclaimer: RECOMMENDATION_DISCLAIMER,
      retrievedAt: screener?.retrievedAt || new Date().toISOString(),
    };
  }
}
