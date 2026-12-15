import { setTimeout as sleep } from 'node:timers/promises';
import type { NewsLog } from '../../arrival/feed/event.ts';
import { errorName } from '../../util/error-name.ts';
import { byPublication, type WhoKnewNote } from '../note-schema.ts';
import type { WhoKnewStore } from '../note-store.ts';

export interface BackfillPassDeps {
  store: WhoKnewStore;
  /** The note with the check added; undefined when the related stories cannot be read here. Throws when a read fails. */
  check: (note: WhoKnewNote) => Promise<WhoKnewNote | undefined>;
  /** Failed reads per note id, kept across passes. */
  attempts: Map<string, number>;
  maxPerPass: number;
  maxAttempts: number;
  log: Pick<NewsLog, 'warn'>;
}

export interface BackfillPass {
  added: number;
  failed: number;
  /** Notes still without the check that a later pass will read. */
  left: number;
  /** The related stories cannot be read here: no later pass can add the check. */
  unreadable: boolean;
}

/**
 * A stored note that lacks the check gets it once. A note whose price after is still to be read
 * again waits, so the two writes never race. A failed read stores nothing and counts one attempt.
 */
const due = (note: WhoKnewNote, attempts: Map<string, number>, maxAttempts: number) =>
  !note.firstPublication &&
  (!note.priceAfter || note.priceAfter.complete) &&
  (attempts.get(note.id) ?? 0) < maxAttempts;

/**
 * One pass: the newest notes without the first publication check, `maxPerPass` at most, each read
 * once and stored again with only the check added. A read that fails leaves the note as it is.
 */
export async function firstPublicationPass({
  store,
  check,
  attempts,
  maxPerPass,
  maxAttempts,
  log,
}: BackfillPassDeps): Promise<BackfillPass> {
  const waiting = byPublication(
    (await store.list()).filter((note) => due(note, attempts, maxAttempts)),
  );
  const pass: BackfillPass = { added: 0, failed: 0, left: waiting.length, unreadable: false };
  for (const listed of waiting.slice(0, maxPerPass)) {
    // The list holds no trades: the note is read whole before the check reads its buys.
    const note = await store.get(listed.id);
    if (!note || note.firstPublication) {
      pass.left--;
      continue;
    }
    try {
      const checked = await check(note);
      if (!checked) return { ...pass, unreadable: true };
      await store.save(checked);
      attempts.delete(note.id);
      pass.added++;
      pass.left--;
    } catch (error) {
      const tries = (attempts.get(note.id) ?? 0) + 1;
      attempts.set(note.id, tries);
      if (tries >= maxAttempts) pass.left--;
      pass.failed++;
      log.warn(
        `whoknew: first publication check of ${note.id} not added (try ${tries} of ${maxAttempts}): ${errorName(error)}`,
      );
    }
  }
  return pass;
}

/** Passes until every stored note has the check or has used its attempts, one `intervalMs` apart. */
export async function runFirstPublicationBackfill(
  deps: BackfillPassDeps & { intervalMs: number; signal: AbortSignal },
): Promise<void> {
  while (!deps.signal.aborted) {
    const pass = await firstPublicationPass(deps);
    if (pass.unreadable || pass.left <= 0) return;
    await sleep(deps.intervalMs, undefined, { signal: deps.signal }).catch(() => undefined);
  }
}
