import { z } from 'zod';
import { evidenceSchema, noteDraftSchema } from '../../data-model.ts';
import { formatSchema } from '../../store/format.ts';

/**
 * What the agent says when a watched wallet buys a token in a buffered pool and the Angler feed holds
 * no item for the token. The agent builds the draft from stored evidence; the model writes none of it.
 */
export const earlyActiveNoteSchema = z.object({
  id: z.string(),
  token: z.object({ symbol: z.string(), mint: z.string() }),
  draft: noteDraftSchema,
  /** Indexes of the sentences a short post keeps: the check, the coverage and the limits. */
  brief: z.array(z.number().int().min(0)),
  evidence: z.array(evidenceSchema),
  /** The transactions the note reports: a later pass reports only purchases not listed here. */
  txs: z.array(z.string()).min(1),
  /** The Who knew notes that show the earlier events of the wallets, for a view to link. */
  earlier: z.array(z.object({ noteId: z.string(), symbol: z.string(), newsId: z.number().int() })),
  format: formatSchema,
  createdAt: z.iso.datetime(),
  demo: z.boolean(),
});
export type EarlyActiveNote = z.infer<typeof earlyActiveNoteSchema>;
