import type { Config } from '../config/config.ts';
import type { Evidence, FollowUp, Note } from '../data-model.ts';
import { LABELS } from '../evidence/silent/labels.ts';
import { feedUnread, hasSilentSection } from '../evidence/silent/silent-hint.ts';
import { type NewsFeed, type NewsSource, newsRequest } from '../sources/angler/index.ts';
import { errorName } from '../util/error-name.ts';
import { MS_PER_SEC } from '../util/time.ts';
import { buildFollowUp } from './build.ts';
import { classify } from './classify.ts';
import type { FollowUpStore } from './store.ts';

export type FollowUpNote = Pick<Note, 'id' | 'move' | 'evidence'>;

export type FollowUpRun = {
  checked: FollowUp[];
  /** Notes whose hour after the first look has not passed yet. */
  waiting: number;
  /** Notes left for the next run because this one reached the read limit. */
  deferred: number;
  /** Notes whose feed read failed; they are tried again next run. */
  failed: number;
};

type Deps = {
  config: {
    angler: Pick<Config['angler'], 'baseUrl' | 'newsLimit' | 'newsPageUrl'>;
    arrival: Pick<Config['arrival'], 'subjectFields'>;
    grade: Pick<Config['grade'], 'delaySec' | 'maxPerRun' | 'maxAttempts'>;
  };
  news: Pick<NewsSource, 'newsFeed'>;
  store: FollowUpStore;
  now: Date;
  /** Failed reads per note across runs; the caller keeps it for the life of the process. */
  attempts: Map<string, number>;
  signal?: AbortSignal | undefined;
  warn: (message: string) => void;
};

/** The note's own item for the window of the first look, and its two ends. */
function firstLookOf(evidence: readonly Evidence[]) {
  const item = evidence.find(
    (entry) => entry.kind === 'news_check' && entry.label === LABELS.newsWindow,
  );
  const [from, to] = String(item?.value ?? '').split(' to ');
  if (!item || !from || !to || Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to))) {
    return undefined;
  }
  return { item, from: new Date(from), at: new Date(to) };
}

const lastId = (evidence: readonly Evidence[]) =>
  Math.max(0, ...evidence.map((item) => Number(item.id.slice(1))));

/**
 * Checks the Angler feed once for each note with no matching Angler news, when an hour has passed
 * since its first look: older notes too. The read covers the window of the first look and the hour
 * after it, on the same symbol the first look read. A check is stored once; a read that failed
 * `GRADE_MAX_ATTEMPTS` runs in a row is stored as "Result unclear.", so no note is read forever.
 */
export async function followUpDue(
  notes: readonly FollowUpNote[],
  deps: Deps,
): Promise<FollowUpRun> {
  const { config, news, store, now, attempts, signal, warn } = deps;
  const run: FollowUpRun = { checked: [], waiting: 0, deferred: 0, failed: 0 };
  let reads = 0;

  for (const note of notes) {
    if (signal?.aborted) break;
    if (!hasSilentSection(note.evidence) || feedUnread(note.evidence)) continue;
    const first = firstLookOf(note.evidence);
    if (!first || (await store.has(note.id))) continue;
    const checkEnd = new Date(first.at.getTime() + config.grade.delaySec * MS_PER_SEC);
    if (now < checkEnd) {
      run.waiting++;
      continue;
    }
    if (reads >= config.grade.maxPerRun) {
      run.deferred++;
      continue;
    }
    reads++;
    const { token } = note.move;
    let feed: (NewsFeed & { full: boolean }) | undefined;
    try {
      const read = await news.newsFeed(token.symbol, first.from, checkEnd);
      feed = { ...read, full: read.published.length >= config.angler.newsLimit };
      attempts.delete(note.id);
    } catch (error) {
      const failures = (attempts.get(note.id) ?? 0) + 1;
      attempts.set(note.id, failures);
      warn(`follow-up: failed ${token.symbol}: ${errorName(error)}`);
      if (failures < config.grade.maxAttempts) {
        run.failed++;
        continue;
      }
      attempts.delete(note.id);
    }
    const followUp = buildFollowUp({
      noteId: note.id,
      verdict: classify(feed, token, {
        firstLook: first.at,
        checkEnd,
        subjectFields: config.arrival.subjectFields,
      }),
      firstLook: first.item,
      firstLookAt: first.at.toISOString(),
      window: { from: first.from.toISOString(), to: checkEnd.toISOString() },
      request: newsRequest(config.angler, token.symbol, first.from, checkEnd),
      checkedAt: now.toISOString(),
      firstId: lastId(note.evidence) + 1,
    });
    await store.save(followUp);
    run.checked.push(followUp);
  }
  return run;
}
