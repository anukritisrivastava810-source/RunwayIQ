import { z } from 'zod';

/**
 * Zod validation schema for POST /api/v1/ai/advisor
 */
export const advisorQuerySchema = z.object({
  message: z
    .string()
    .max(1000, 'message must be at most 1000 characters')
    .optional(),
  conversationHistory: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(4000, 'conversationHistory content must be at most 4000 characters'),
      }),
    )
    .optional(),
  companyId: z.string().optional(),
});
