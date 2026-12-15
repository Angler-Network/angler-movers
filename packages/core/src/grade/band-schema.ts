import { z } from 'zod';

export const directionSchema = z.enum(['up', 'down', 'flat']);
export type Direction = z.infer<typeof directionSchema>;

export const bandSchema = z.enum(['flat', 'small', 'large']);
export type Band = z.infer<typeof bandSchema>;

/** Where the band edges lie, in percent of price. Stored with the expectation, so a later config change never re-grades a note. */
export const bandEdgesSchema = z.object({
  flatPct: z.number().positive(),
  largePct: z.number().positive(),
});
export type BandEdges = z.infer<typeof bandEdgesSchema>;
