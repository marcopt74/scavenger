import { z } from 'zod';
import { CONVERSATION_TONES, PROVIDER_IDS } from '../../shared/types.js';

export const providerIdSchema = z.enum(PROVIDER_IDS);

export const providerSelectionSchema = z
  .object({
    provider: providerIdSchema,
    model: z.string().optional(),
    baseUrl: z.string().optional(),
  })
  .optional();

export const toneSchema = z.enum(CONVERSATION_TONES).optional();
