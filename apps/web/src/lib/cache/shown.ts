import type { Groundable } from '@angler-movers/core';
import { describeIssues, groundedOnly } from '../../core.ts';

/** The notes the web view shows: a note that fails the grounding check is left out and reported. */
export function shown<T extends Groundable>(notes: readonly T[]): T[] {
  return groundedOnly(notes, (note, issues) =>
    console.warn(`Note ${note.id} is not shown:\n${describeIssues(issues)}`),
  );
}
