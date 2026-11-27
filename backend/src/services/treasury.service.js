import { TreasuryRepository } from '../repositories/treasury.repository.js';
import { marketDataService } from './marketData.service.js';
import { ApiError } from '../utils/ApiError.js';
import { CONSTANTS } from '../config/constants.js';
import prisma from '../config/prisma.js';

const defaultRepository = new TreasuryRepository();

export class TreasuryService {
  constructor(marketData = marketDataService, repository = defaultRepository) {
    this.marketDataService = marketData;
    this.repository = repository;
  }

  async createTreasury(data) {
    const isMarketAsset = ['STOCK', 'ETF', 'MUTUAL_FUND', 'CRYPTO'].includes(data.assetType);
    if (isMarketAsset) {
      if (!data.ticker || !data.ticker.trim()) {
        throw new ApiError(400, 'Ticker symbol is required for market-priced investments');
      }
      if (data.units == null || Number(data.units) <= 0) {
        throw new ApiError(400, 'Quantity/units must be greater than 0 for market-priced investments');
      }
      if (data.purchasePrice == null || Number(data.purchasePrice) < 0) {
        throw new ApiError(400, 'Purchase price per unit must be non-negative');
      }
    }
    return await this.repository.create(data);
  }

  async getTreasuryById(id) {
    return await this.repository.findById(id);
  }

  async getAllTreasurys(skip, take) {
    return await this.repository.findAll(skip, take);
  }

  async updateTreasury(id, data) {
    if (data.assetType) {
      const isMarketAsset = ['STOCK', 'ETF', 'MUTUAL_FUND', 'CRYPTO'].includes(data.assetType);
      if (isMarketAsset) {
        if (data.ticker !== undefined && (!data.ticker || !data.ticker.trim())) {
          throw new ApiError(400, 'Ticker symbol is required for market-priced investments');
        }
        if (data.units !== undefined && (data.units == null || Number(data.units) <= 0)) {
          throw new ApiError(400, 'Quantity/units must be greater than 0 for market-priced investments');
        }
      }
    }
    return await this.repository.update(id, data);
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
}
