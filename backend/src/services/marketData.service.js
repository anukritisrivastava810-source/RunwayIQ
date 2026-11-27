import { ApiError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';
import { CONSTANTS } from '../config/constants.js';
import { env } from '../config/env.js';
import { cacheService } from './cache.service.js';

const SAFE_SCREENER_CACHE_KEY = 'treasury:safe_investment_screener:v1';
const SAFE_SCREENER_TTL_SECONDS = 20 * 60; // 20 minutes to respect Twelve Data 8 calls/min limit

export const CURATED_SAFE_BASKET = [
  {
    ticker: 'SGOV',
    name: 'iShares 0-3 Month Treasury Bond ETF',
    assetType: 'ETF',
    riskTier: 'ultra_safe',
    currency: 'USD',
    fallbackPrice: 100.42,
    fallback1yReturnPercent: 5.15,
    fallbackYieldPercent: 5.10,
  },
  {
    ticker: 'BIL',
    name: 'SPDR Bloomberg 1-3 Month T-Bill ETF',
    assetType: 'ETF',
    riskTier: 'ultra_safe',
    currency: 'USD',
    fallbackPrice: 91.55,
    fallback1yReturnPercent: 5.05,
    fallbackYieldPercent: 5.02,
  },
  {
    ticker: 'BND',
    name: 'Vanguard Total Bond Market ETF',
    assetType: 'ETF',
    riskTier: 'conservative',
    currency: 'USD',
    fallbackPrice: 72.80,
    fallback1yReturnPercent: 4.85,
    fallbackYieldPercent: 4.25,
  },
  {
    ticker: 'VOO',
    name: 'Vanguard S&P 500 ETF',
    assetType: 'ETF',
    riskTier: 'conservative',
    currency: 'USD',
    fallbackPrice: 515.20,
    fallback1yReturnPercent: 18.40,
    fallbackYieldPercent: 1.32,
  },
  {
    ticker: 'SCHD',
    name: 'Schwab U.S. Dividend Equity ETF',
    assetType: 'ETF',
    riskTier: 'conservative',
    currency: 'USD',
    fallbackPrice: 82.40,
    fallback1yReturnPercent: 11.20,
    fallbackYieldPercent: 3.45,
  },
  {
    ticker: 'MSFT',
    name: 'Microsoft Corporation',
    assetType: 'STOCK',
    riskTier: 'balanced',
    currency: 'USD',
    fallbackPrice: 428.50,
    fallback1yReturnPercent: 19.80,
    fallbackYieldPercent: 0.72,
  },
  {
    ticker: 'AAPL',
    name: 'Apple Inc.',
    assetType: 'STOCK',
    riskTier: 'balanced',
    currency: 'USD',
    fallbackPrice: 229.10,
    fallback1yReturnPercent: 16.50,
    fallbackYieldPercent: 0.45,
  },
  {
    ticker: 'BRK.B',
    name: 'Berkshire Hathaway Inc. Class B',
    assetType: 'STOCK',
    riskTier: 'balanced',
    currency: 'USD',
    fallbackPrice: 462.30,
    fallback1yReturnPercent: 15.90,
    fallbackYieldPercent: 0.0,
  },
];

export class MarketDataService {
  /**
   * @param {string} [apiKey] Twelve Data API Key
   * @param {string} [baseUrl] Base URL for Twelve Data API
   * @param {number} [timeoutMs] Request timeout in milliseconds
   * @param {number} [cacheTtlMs] Cache TTL in milliseconds
   */
  constructor(
    apiKey = process.env.TWELVE_DATA_API_KEY,
    baseUrl = process.env.TWELVE_DATA_BASE_URL || 'https://api.twelvedata.com',
    timeoutMs = CONSTANTS.MARKET_DATA?.DEFAULT_TIMEOUT_MS || 8000,
    cacheTtlMs = env.marketDataCacheTtlMs || CONSTANTS.MARKET_DATA?.DEFAULT_CACHE_TTL_MS || 900000
  ) {
    this.apiKey = apiKey;
    this.baseUrl = (baseUrl || 'https://api.twelvedata.com').replace(/\/+$/, '');
    this.timeoutMs = timeoutMs;
    this.cacheTtlMs = cacheTtlMs;
    this.cache = new Map();
    this.pendingRequests = new Map();
  }

  /**
   * Validates and normalizes ticker symbol
   * @param {string} ticker
   * @returns {string} Normalized uppercase ticker
   */
  validateTicker(ticker) {
    if (!ticker || typeof ticker !== 'string' || !ticker.trim()) {
      throw new ApiError(400, 'Ticker symbol is required and must be a non-empty string');
    }

    const cleaned = ticker.trim().toUpperCase();

    // Standard ticker format: letters, numbers, dot, hyphen, colon, slash (for crypto pairs like BTC/USD)
    if (!/^[A-Z0-9.\-:\/]{1,20}$/.test(cleaned)) {
      throw new ApiError(400, `Invalid ticker symbol format: '${ticker}'`);
    }

    return cleaned;
  }

  /**
   * Generates a normalized cache key based on ticker and currency
   * @param {string} symbol
   * @param {string|null} [currency]
   * @returns {string}
   */
  getCacheKey(symbol, currency = null) {
    const normSymbol = this.validateTicker(symbol);
    const normCurrency = currency ? String(currency).trim().toUpperCase() : 'DEFAULT';
    return `${normSymbol}:${normCurrency}`;
  }

  /**
   * Retrieves an item from the cache if available
   * @param {string} symbol
   * @param {string|null} [currency]
   * @returns {{ entry: object, isExpired: boolean } | null}
   */
  getFromCache(symbol, currency = null) {
    const key = this.getCacheKey(symbol, currency);
    const entry = this.cache.get(key);
    if (!entry) return null;

    const now = Date.now();
    const isExpired = now >= entry.expiresAt;
    return { entry, isExpired };
  }

  /**
   * Stores quote in in-memory cache with specified TTL
   * @param {string} symbol
   * @param {string|null} currency
   * @param {object} data
   * @param {number} [ttlMs]
   */
  setCache(symbol, currency, data, ttlMs = this.cacheTtlMs) {
    const key = this.getCacheKey(symbol, currency);
    const now = Date.now();
    const entry = {
      ...data,
      fetchedAt: now,
      expiresAt: now + ttlMs,
    };
    this.cache.set(key, entry);
    return entry;
  }

  /**
   * Clears the entire cache and pending requests (useful for tests)
   */
  clearCache() {
    this.cache.clear();
    this.pendingRequests.clear();
  }

  /**
   * Deletes a specific ticker from cache
   * @param {string} symbol
   * @param {string|null} [currency]
   */
  invalidate(symbol, currency = null) {
    const key = this.getCacheKey(symbol, currency);
    this.cache.delete(key);
  }

  /**
   * Returns cache metrics
   */
  getCacheStats() {
    return {
      size: this.cache.size,
      pendingRequests: this.pendingRequests.size,
      keys: Array.from(this.cache.keys()),
    };
  }

  /**
   * Validates and normalizes an ISO currency code (e.g. 'USD', 'EUR')
   * @param {string} currency
   * @returns {string}
   */
  validateCurrencyCode(currency) {
    if (!currency || typeof currency !== 'string' || !currency.trim()) {
      throw new ApiError(400, 'Currency code is required and must be a non-empty string');
    }
    const cleaned = currency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(cleaned)) {
      throw new ApiError(400, `Invalid currency code format: '${currency}'`);
    }
    return cleaned;
  }

  /**
   * Generates a normalized cache key for an FX pair
   * @param {string} fromCurrency
   * @param {string} toCurrency
   * @returns {string}
   */
  getFxCacheKey(fromCurrency, toCurrency) {
    const from = this.validateCurrencyCode(fromCurrency);
    const to = this.validateCurrencyCode(toCurrency);
    return `FX:${from}/${to}`;
  }

  /**
   * Shared provider HTTP fetch + timeout + Twelve Data error handling
   * @private
   */
  async _requestProviderJson(url, symbolLabel) {
    if (!this.apiKey) {
      throw new ApiError(500, 'Market data provider API key is not configured');
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    let response;
    let data;

    try {
      response = await fetch(url, {
        signal: controller.signal,
        headers: {
          'Accept': 'application/json',
        },
      });
    } catch (err) {
      clearTimeout(timeoutId);
      if (err.name === 'AbortError') {
        throw new ApiError(504, `Market data request timed out after ${this.timeoutMs}ms`);
      }
      logger.error(`Network error connecting to market data provider: ${err.message}`);
      throw new ApiError(502, `Failed to connect to market data provider: ${err.message}`);
    } finally {
      clearTimeout(timeoutId);
    }

    try {
      data = await response.json();
    } catch (err) {
      throw new ApiError(502, 'Malformed response from market data provider: invalid JSON');
    }

    // Handle Twelve Data error payloads (Twelve Data typically returns { status: "error", code: 4xx, message: "..." })
    if (data && (data.status === 'error' || (data.code !== undefined && Number(data.code) !== 200))) {
      const code = Number(data.code);
      const message = data.message || 'Market data provider error';

      if (code === 401 || /apikey|api_key|authentication|unauthorized/i.test(message)) {
        throw new ApiError(502, 'Market data provider authentication failed');
      }

      if (code === 429 || /rate limit|call limit|credits/i.test(message)) {
        throw new ApiError(429, `Market data rate limit exceeded: ${message}`);
      }

      if (code === 404 || code === 400 || /not found|symbol|figi/i.test(message)) {
        throw new ApiError(400, `Invalid ticker or symbol not found: '${symbolLabel}'. ${message}`);
      }

      throw new ApiError(502, `Market data provider error: ${message}`);
    }

    if (!response.ok) {
      throw new ApiError(
        response.status >= 500 ? 502 : response.status,
        `Market data provider returned HTTP ${response.status}`
      );
    }

    return data;
  }

  /**
   * Internal fetch method to communicate with Twelve Data /price endpoint
   * @private
   */
  async _fetchFromProvider(symbol, currency, ttlMs) {
    const url = `${this.baseUrl}/price?symbol=${encodeURIComponent(symbol)}&apikey=${this.apiKey}`;
    const data = await this._requestProviderJson(url, symbol);

    // Validate that the returned price is numeric and valid
    if (data.price === undefined || data.price === null || String(data.price).trim() === '') {
      throw new ApiError(502, 'Malformed response from market data provider: missing price field');
    }

    const numericPrice = Number(data.price);
    if (isNaN(numericPrice) || numericPrice < 0) {
      throw new ApiError(502, `Malformed response from market data provider: invalid numeric price '${data.price}'`);
    }

    const retrievedAt = new Date().toISOString();
    const quoteData = {
      ticker: symbol,
      price: numericPrice,
      currency: currency || null,
      retrievedAt,
    };

    // Store in cache
    this.setCache(symbol, currency, quoteData, ttlMs);

    return {
      ...quoteData,
      cached: false,
      cacheStatus: 'MISS',
      source: 'LIVE',
      ageSeconds: 0,
      isRealTime: false,
      isStale: false,
    };
  }

  /**
   * Internal fetch method to communicate with Twelve Data /exchange_rate endpoint
   * @private
   */
  async _fetchFxFromProvider(fromCurrency, toCurrency, cacheKey, ttlMs) {
    const pair = `${fromCurrency}/${toCurrency}`;
    const url = `${this.baseUrl}/exchange_rate?symbol=${encodeURIComponent(pair)}&apikey=${this.apiKey}`;
    const data = await this._requestProviderJson(url, pair);

    const rawRate = data.rate !== undefined && data.rate !== null ? data.rate : data.price;
    if (rawRate === undefined || rawRate === null || String(rawRate).trim() === '') {
      throw new ApiError(502, 'Malformed response from market data provider: missing FX rate field');
    }

    const numericRate = Number(rawRate);
    if (!Number.isFinite(numericRate) || numericRate <= 0) {
      throw new ApiError(502, `Malformed response from market data provider: invalid FX rate '${rawRate}'`);
    }

    const retrievedAt = new Date().toISOString();
    const now = Date.now();
    const fxData = {
      fromCurrency,
      toCurrency,
      pair,
      rate: numericRate,
      retrievedAt,
      fetchedAt: now,
      expiresAt: now + ttlMs,
    };
    this.cache.set(cacheKey, fxData);

    return {
      fromCurrency,
      toCurrency,
      pair,
      rate: numericRate,
      retrievedAt,
      cached: false,
      cacheStatus: 'MISS',
      source: 'LIVE',
      ageSeconds: 0,
      isStale: false,
    };
  }

  /**
   * Fetches and caches FX exchange rate from [fromCurrency] to [toCurrency].
   * Short-circuits to rate = 1.0 when fromCurrency === toCurrency.
   * Coalesces concurrent requests and supports stale cache fallback.
   */
  async getExchangeRate(fromCurrency, toCurrency, options = {}) {
    const { forceRefresh = false, allowStale = false, ttlMs = this.cacheTtlMs } = options;
    const from = this.validateCurrencyCode(fromCurrency);
    const to = this.validateCurrencyCode(toCurrency);
    const pair = `${from}/${to}`;

    if (from === to) {
      return {
        fromCurrency: from,
        toCurrency: to,
        pair,
        rate: 1.0,
        retrievedAt: new Date().toISOString(),
        cached: false,
        cacheStatus: 'IDENTITY',
        source: 'IDENTITY',
        ageSeconds: 0,
        isStale: false,
      };
    }

    const cacheKey = this.getFxCacheKey(from, to);

    if (!forceRefresh) {
      const entry = this.cache.get(cacheKey);
      if (entry && Date.now() < entry.expiresAt) {
        const ageSeconds = Math.max(0, Math.floor((Date.now() - entry.fetchedAt) / 1000));
        return {
          fromCurrency: entry.fromCurrency,
          toCurrency: entry.toCurrency,
          pair: entry.pair,
          rate: entry.rate,
          retrievedAt: entry.retrievedAt,
          cached: true,
          cacheStatus: 'HIT',
          source: 'CACHE',
          ageSeconds,
          isStale: false,
        };
      }
    }

    if (this.pendingRequests.has(cacheKey)) {
      return await this.pendingRequests.get(cacheKey);
    }

    const fetchPromise = (async () => {
      try {
        return await this._fetchFxFromProvider(from, to, cacheKey, ttlMs);
      } catch (err) {
        if (allowStale) {
          const entry = this.cache.get(cacheKey);
          if (entry) {
            const ageSeconds = Math.max(0, Math.floor((Date.now() - entry.fetchedAt) / 1000));
            logger.warn(`FX provider failed for '${pair}'. Returning stale FX rate from ${entry.retrievedAt}`);
            return {
              fromCurrency: entry.fromCurrency,
              toCurrency: entry.toCurrency,
              pair: entry.pair,
              rate: entry.rate,
              retrievedAt: entry.retrievedAt,
              cached: true,
              cacheStatus: 'STALE',
              source: 'STALE',
              ageSeconds,
              isStale: true,
              staleReason: `Provider error: ${err.message}`,
            };
          }
        }
        throw err;
      } finally {
        this.pendingRequests.delete(cacheKey);
      }
    })();

    this.pendingRequests.set(cacheKey, fetchPromise);
    return await fetchPromise;
  }

  /**
   * Fetches the latest price for a ticker from cache or Twelve Data /price endpoint
   * Coalesces concurrent in-flight requests for the same ticker to prevent duplicate API hits
   * @param {string} ticker Ticker symbol (e.g. 'AAPL', 'SPY', 'BTC/USD')
   * @param {string} [currency] Optional currency hint
   * @param {object} [options] Options: { forceRefresh, allowStale, ttlMs }
   * @returns {Promise<{ ticker: string, price: number, currency: string|null, retrievedAt: string, cached: boolean, cacheStatus: string, source: string, ageSeconds: number, isRealTime: boolean, isStale: boolean }>}
   */
  async getPrice(ticker, currency = null, options = {}) {
    const { forceRefresh = false, allowStale = false, ttlMs = this.cacheTtlMs } = options;
    const symbol = this.validateTicker(ticker);
    const cacheKey = this.getCacheKey(symbol, currency);

    // 1. Check in-memory cache
    if (!forceRefresh) {
      const cached = this.getFromCache(symbol, currency);
      if (cached && !cached.isExpired) {
        const { entry } = cached;
        const ageSeconds = Math.max(0, Math.floor((Date.now() - entry.fetchedAt) / 1000));
        return {
          ticker: entry.ticker,
          price: entry.price,
          currency: entry.currency,
          retrievedAt: entry.retrievedAt,
          cached: true,
          cacheStatus: 'HIT',
          source: 'CACHE',
          ageSeconds,
          isRealTime: false,
          isStale: false,
        };
      }
    }

    // 2. In-flight request deduplication (Promise Coalescing)
    if (this.pendingRequests.has(cacheKey)) {
      return await this.pendingRequests.get(cacheKey);
    }

    // 3. Initiate fetch and register in pendingRequests
    const fetchPromise = (async () => {
      try {
        return await this._fetchFromProvider(symbol, currency, ttlMs);
      } catch (err) {
        // If provider fails and allowStale is enabled, check if an expired cache entry exists
        if (allowStale) {
          const cached = this.getFromCache(symbol, currency);
          if (cached) {
            const { entry } = cached;
            const ageSeconds = Math.max(0, Math.floor((Date.now() - entry.fetchedAt) / 1000));
            logger.warn(`Provider failed for ticker '${symbol}'. Returning stale cache entry from ${entry.retrievedAt}`);
            return {
              ticker: entry.ticker,
              price: entry.price,
              currency: entry.currency,
              retrievedAt: entry.retrievedAt,
              cached: true,
              cacheStatus: 'STALE',
              source: 'STALE',
              ageSeconds,
              isRealTime: false,
              isStale: true,
              staleReason: `Provider error: ${err.message}`,
            };
          }
        }
        throw err;
      } finally {
        this.pendingRequests.delete(cacheKey);
      }
    })();

    this.pendingRequests.set(cacheKey, fetchPromise);
    return await fetchPromise;
  }

  /**
   * Parses trailing 1-year return % from Twelve Data batch /time_series payload.
   * @private
   */
  _extractSeriesReturnPercent(seriesEntry) {
    const values = seriesEntry?.values;
    if (!Array.isArray(values) || values.length < 2) return null;
    const latestClose = Number(values[0]?.close);
    const oldestClose = Number(values[values.length - 1]?.close);
    if (!Number.isFinite(latestClose) || !Number.isFinite(oldestClose) || oldestClose <= 0) {
      return null;
    }
    return Math.round(((latestClose - oldestClose) / oldestClose) * 10000) / 100;
  }

  /**
   * Fetches live quotes & 1-year trailing performance for the curated 8-asset
   * safe treasury basket using Twelve Data batch endpoints (2 API calls total)
   * cached for 20 minutes in CacheService, with realistic reference fallbacks
   * when API keys are absent or rate-limited.
   */
  async getSafeInvestmentCandidates(options = {}) {
    const { forceRefresh = false } = options;

    if (!forceRefresh) {
      const cachedSnapshot = await cacheService.get(SAFE_SCREENER_CACHE_KEY);
      if (cachedSnapshot) {
        return {
          ...cachedSnapshot,
          cached: true,
          cacheStatus: 'HIT',
        };
      }
    }

    if (this.pendingRequests.has(SAFE_SCREENER_CACHE_KEY)) {
      return await this.pendingRequests.get(SAFE_SCREENER_CACHE_KEY);
    }

    const fetchScreenerPromise = (async () => {
      const symbols = CURATED_SAFE_BASKET.map(item => item.ticker).join(',');
      let quoteMap = {};
      let seriesMap = {};
      let hasLiveQuotes = false;
      let fallbackReason = null;

      if (!this.apiKey) {
        fallbackReason = 'Twelve Data API key not configured';
      } else {
        try {
          const quoteUrl = `${this.baseUrl}/quote?symbol=${encodeURIComponent(symbols)}&apikey=${this.apiKey}`;
          const seriesUrl = `${this.baseUrl}/time_series?symbol=${encodeURIComponent(symbols)}&interval=1month&outputsize=13&apikey=${this.apiKey}`;

          const [quoteResult, seriesResult] = await Promise.allSettled([
            this._requestProviderJson(quoteUrl, symbols),
            this._requestProviderJson(seriesUrl, symbols),
          ]);

          if (quoteResult.status === 'fulfilled' && quoteResult.value && typeof quoteResult.value === 'object') {
            quoteMap = quoteResult.value;
            hasLiveQuotes = true;
          } else if (quoteResult.status === 'rejected') {
            fallbackReason = quoteResult.reason?.message || 'Market quote batch failed';
            logger.warn(`Safe screener /quote fallback triggered: ${fallbackReason}`);
          }

          if (seriesResult.status === 'fulfilled' && seriesResult.value && typeof seriesResult.value === 'object') {
            seriesMap = seriesResult.value;
          } else if (seriesResult.status === 'rejected') {
            logger.warn(`Safe screener /time_series fallback: ${seriesResult.reason?.message}`);
          }
        } catch (err) {
          fallbackReason = err?.message || 'Market screener request failed';
          logger.warn(`Safe screener fallback triggered: ${fallbackReason}`);
        }
      }

      const retrievedAt = new Date().toISOString();
      const candidates = CURATED_SAFE_BASKET.map(item => {
        const rawQuote = quoteMap[item.ticker];
        const parsedQuotePrice = Number(rawQuote?.close ?? rawQuote?.price);
        const isLiveQuote =
          hasLiveQuotes &&
          rawQuote &&
          rawQuote.status !== 'error' &&
          Number.isFinite(parsedQuotePrice) &&
          parsedQuotePrice > 0;

        const livePrice = isLiveQuote
          ? Math.round(parsedQuotePrice * 100) / 100
          : item.fallbackPrice;

        const rawSeries = seriesMap[item.ticker];
        const seriesPriceReturn = this._extractSeriesReturnPercent(rawSeries);
        // Ultra-safe T-bill ETFs distribute returns via monthly dividend yield while price hugs par (~$100),
        // so combine price return with reference T-bill yield if price-only series is near zero.
        let trailing1yReturnPercent;
        if (seriesPriceReturn !== null) {
          trailing1yReturnPercent =
            item.riskTier === 'ultra_safe'
              ? Math.round((seriesPriceReturn + item.fallbackYieldPercent) * 100) / 100
              : Math.round((seriesPriceReturn + (item.fallbackYieldPercent || 0)) * 100) / 100;
        } else {
          trailing1yReturnPercent = item.fallback1yReturnPercent;
        }

        return {
          ticker: item.ticker,
          name: item.name,
          assetType: item.assetType,
          riskTier: item.riskTier,
          currency: rawQuote?.currency || item.currency,
          livePrice,
          trailing1yReturnPercent,
          estimatedYieldPercent: item.fallbackYieldPercent,
          isLiveQuote,
        };
      });

      const anyLive = candidates.some(c => c.isLiveQuote);
      const snapshot = {
        candidates,
        source: anyLive ? 'LIVE' : 'REFERENCE_FALLBACK',
        isFallback: !anyLive,
        ...(fallbackReason && !anyLive ? { fallbackReason } : {}),
        retrievedAt,
        cached: false,
        cacheStatus: 'MISS',
      };

      await cacheService.set(SAFE_SCREENER_CACHE_KEY, snapshot, SAFE_SCREENER_TTL_SECONDS);
      return snapshot;
    })().finally(() => {
      this.pendingRequests.delete(SAFE_SCREENER_CACHE_KEY);
    });

    this.pendingRequests.set(SAFE_SCREENER_CACHE_KEY, fetchScreenerPromise);
    return await fetchScreenerPromise;
  }
}

export const marketDataService = new MarketDataService();
