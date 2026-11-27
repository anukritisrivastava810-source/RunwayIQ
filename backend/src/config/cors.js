import { ApiError } from '../utils/ApiError.js';
import { env } from './env.js';

/**
 * Normalizes an origin URL string by extracting scheme + host (+ port)
 * and stripping paths, trailing slashes, and queries.
 */
export const normalizeOrigin = (str) => {
  if (!str) return '';
  const trimmed = str.trim();
  if (trimmed === '*') return '*';
  try {
    const url = new URL(trimmed);
    return url.origin;
  } catch {
    return trimmed.replace(/\/+$/, '');
  }
};

/**
 * Returns the list of permitted origins, including defaults and
 * any comma-separated values from environment variables.
 */
export const getAllowedOrigins = () => {
  const defaults = [
    'https://anukritisrivastava810-source.github.io',
  ];

  const envOrigins = [
    env.corsOrigin,
    process.env.CORS_ORIGIN,
    process.env.FRONTEND_URL,
  ]
    .filter(Boolean)
    .flatMap((val) => val.split(','))
    .map((s) => normalizeOrigin(s))
    .filter(Boolean);

  return Array.from(new Set([...defaults, ...envOrigins]));
};

/**
 * Validates whether an incoming Origin header is allowed.
 * Requests without an Origin header (mobile apps, curl, health checks) are allowed.
 */
export const isOriginAllowed = (origin, allowedOrigins = getAllowedOrigins()) => {
  // Allow requests with no origin (curl, server-to-server, mobile native, health checks)
  if (!origin) return true;

  // Wildcard configured in allowed origins
  if (allowedOrigins.includes('*')) return true;

  const normalized = normalizeOrigin(origin);

  // Exact match against allowed origins list
  if (allowedOrigins.includes(normalized)) return true;

  // Allow any localhost or 127.0.0.1 on any port (http or https)
  const localhostRegex = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;
  if (localhostRegex.test(normalized)) return true;

  return false;
};

/**
 * Express CORS options object with preflight support, credential reflection,
 * and clean 403 ApiError handling on rejected origins.
 */
export const corsOptions = {
  origin: (origin, callback) => {
    if (isOriginAllowed(origin)) {
      callback(null, true);
    } else {
      callback(new ApiError(403, 'CORS policy: No access granted for this origin'));
    }
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin'],
  exposedHeaders: ['Authorization'],
  credentials: true,
  optionsSuccessStatus: 204,
};
