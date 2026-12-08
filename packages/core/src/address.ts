import { z } from 'zod';

/** A Solana address (mint, pool, account): base58, 32 to 44 characters. */
export const base58Address = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
