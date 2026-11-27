import { Prisma } from '@prisma/client';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';

export const errorHandler = (err, req, res, next) => {
  logger.error(err);

  if (err instanceof ApiError) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
      errors: err.errors,
    });
  }

  // Translate Prisma known request errors into actionable HTTP status codes
  if (
    err instanceof Prisma.PrismaClientKnownRequestError ||
    err?.name === 'PrismaClientKnownRequestError'
  ) {
    if (err.code === 'P2002') {
      const target = Array.isArray(err.meta?.target)
        ? err.meta.target.join(', ')
        : err.meta?.target;
      return res.status(409).json({
        success: false,
        message: target
          ? `A record with this ${target} already exists`
          : 'Duplicate record violates unique constraint',
        code: 'P2002',
      });
    }

    if (err.code === 'P2003') {
      const field = err.meta?.field_name || 'reference';
      return res.status(400).json({
        success: false,
        message: `Invalid reference (${field}). Related record does not exist.`,
        code: 'P2003',
      });
    }

    if (err.code === 'P2025') {
      return res.status(404).json({
        success: false,
        message: err.meta?.cause || 'Requested record was not found',
        code: 'P2025',
      });
    }

    return res.status(400).json({
      success: false,
      message: `Database request error (${err.code || 'PRISMA_ERROR'})`,
      code: err.code,
    });
  }

  // Translate Prisma client validation errors (invalid types, dates, enums, unknown args)
  if (
    err instanceof Prisma.PrismaClientValidationError ||
    err?.name === 'PrismaClientValidationError'
  ) {
    return res.status(400).json({
      success: false,
      message: 'Invalid data format or missing required fields for database operation',
    });
  }

  // Handle malformed JSON request bodies
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      success: false,
      message: 'Malformed JSON in request body',
    });
  }

  return res.status(500).json({
    success: false,
    message: 'Internal Server Error',
  });
};
