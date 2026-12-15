import { z } from 'zod';

/** A raw token amount in base units. Digits only, so `BigInt` cannot throw or read hex. */
export const rawAmount = z.string().regex(/^\d+$/);
