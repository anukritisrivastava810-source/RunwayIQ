import dotenv from 'dotenv';

dotenv.config();

export const env = {
  port: process.env.PORT || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  corsOrigin: process.env.CORS_ORIGIN || process.env.FRONTEND_URL || '',
  twelveDataApiKey: process.env.TWELVE_DATA_API_KEY,
  twelveDataBaseUrl: process.env.TWELVE_DATA_BASE_URL || 'https://api.twelvedata.com',
  marketDataCacheTtlMs: process.env.MARKET_DATA_CACHE_TTL_MS
    ? Number(process.env.MARKET_DATA_CACHE_TTL_MS)
    : 15 * 60 * 1000,
  // AI Advisor configuration
  aiProvider: process.env.AI_PROVIDER || 'gemini',
  aiBaseUrl: (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
  aiModel: process.env.AI_MODEL || 'gemini-1.5-flash',
  openaiApiKey: process.env.OPENAI_API_KEY || null,
  geminiApiKey: process.env.GEMINI_API_KEY || null,
  aiTimeoutMs: process.env.AI_TIMEOUT_MS ? Number(process.env.AI_TIMEOUT_MS) : 15000,
};
