import type { Config, NoteStore, WhoKnew } from '@angler-movers/core';
import { z } from 'zod';

export type StoreToolContext = {
  config: Config;
  moves: Pick<NoteStore, 'list' | 'get' | 'olderCount'>;
  whoKnew: WhoKnew;
  /** Values that must never leave the process in a result. */
  secrets: readonly string[];
};

/** The text of these tools is the layout of the terminal; this asks for the Markdown with a link on every figure. */
export const markdown = z
  .boolean()
  .optional()
  .describe(
    'Return Markdown with a link on every figure, instead of the plain layout with numbered sources',
  );
