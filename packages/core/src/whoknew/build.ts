import type { NewsEvent } from '../arrival/event.ts';
import { topPools } from '../evidence/coingecko-items.ts';
import { numberKeyed } from '../evidence/draft.ts';
import { checkGrounding, describeIssues, UngroundedNoteError } from '../note/index.ts';
import { type BufferState, type KeyedDraft, pollOnce } from '../prenews/index.ts';
import { NOTE_FORMATS } from '../store/format.ts';
import { iso, MS_PER_SEC } from '../time.ts';
import { type WhoKnewNote, whoKnewNoteId } from './model.ts';
import {
  type BuildDeps,
  endsBefore,
  hasTrades,
  type NoteInput,
  newsItems,
  type Prepared,
  poolEvidence,
  tokenItem,
} from './pool-evidence.ts';
import { type BuiltDraft, buildDraft, type Chosen } from './sentences.ts';

export type { BuildDeps, Prepared } from './pool-evidence.ts';

export async function prepare(
  event: NewsEvent,
  buffer: BufferState,
  { config, source, warn, now }: BuildDeps,
): Promise<Prepared> {
  const pools = await source.tokenPools(event.mint);
  const refs = topPools(pools.data.data, event.mint, config.prenews.poolsPerToken).map((pool) => ({
    pool: pool.attributes.address,
    mint: event.mint,
  }));
  // A pool the buffer lacks, or whose buffered trades end before the publication, is read once more.
  // The buffered trades are the start of that read, so it only adds to them.
  const publishedAt = Date.parse(event.publishedAt);
  const stale = refs.filter(
    ({ pool }) => !hasTrades(buffer, pool) || endsBefore(buffer, pool, publishedAt),
  );
  const previous = stale.flatMap(({ pool }) =>
    buffer.pools[pool] && hasTrades(buffer, pool) ? [[pool, buffer.pools[pool]] as const] : [],
  );
  const { pools: snapshot } = await pollOnce({ pools: Object.fromEntries(previous) }, stale, {
    source,
    config,
    warn,
    now,
    keepAll: true,
  });
  return { refs, tokenPage: { url: pools.pageUrl, endpoint: pools.endpoint }, snapshot };
}

/** Pools with trades come first: an empty pool is one line and belongs below them. */
function tradedFirst(chosen: readonly Chosen[]): Chosen[] {
  const empty = ({ flow }: Chosen) =>
    flow.analysis.window.buyCount + flow.analysis.window.sellCount > 0 ? 0 : 1;
  return [...chosen].sort((a, b) => empty(a) - empty(b));
}

function assembleNote(
  { event, deps, at }: NoteInput,
  built: BuiltDraft,
  evidence: WhoKnewNote['evidence'],
): WhoKnewNote {
  const { draft, summary, brief, why, afterParts } = built;
  const horizonEnd =
    Date.parse(event.publishedAt) + deps.config.whoKnew.afterHorizonSec * MS_PER_SEC;
  return {
    id: whoKnewNoteId(event.newsId, event.mint),
    news: {
      id: event.newsId,
      title: event.title,
      url: event.url,
      publishedAt: event.publishedAt,
      ...(event.ingestedAt && { ingestedAt: event.ingestedAt }),
    },
    token: { symbol: event.symbol, mint: event.mint },
    draft,
    summary,
    ...(why && { why }),
    brief,
    evidence,
    priceAfter: {
      horizonEndsAt: iso(horizonEnd),
      complete: Date.parse(at) >= horizonEnd,
      pools: afterParts,
    },
    format: NOTE_FORMATS.whoknew,
    createdAt: at,
    demo: deps.config.demoMode,
  };
}

/**
 * The note for one news event, from the buffer where it holds the pool and from the arrival's
 * snapshot where it does not. Null when no pool has trade data: a note with nothing to show is not
 * written, and `onSkip` is told why. Throws if the draft fails the grounding check, which is a bug and never a note.
 */
export async function finish(
  event: NewsEvent,
  prepared: Prepared,
  buffer: BufferState,
  deps: BuildDeps,
  onSkip: (reason: string) => void = () => undefined,
): Promise<WhoKnewNote | null> {
  const nowMs = deps.now();
  const input: NoteInput = {
    event,
    prepared,
    buffer,
    deps,
    publishedAt: Date.parse(event.publishedAt),
    nowMs,
    at: iso(nowMs),
    receiverBudget: { left: deps.config.whoKnew.receiverMaxCalls },
  };
  const items: KeyedDraft[] = [...newsItems(event, input.at), tokenItem(input)];
  const chosen: Chosen[] = [];
  for (const [index, ref] of prepared.refs.entries()) {
    const found = await poolEvidence(input, ref, index);
    if (!found) continue;
    chosen.push(found.chosen);
    items.push(...found.items);
  }
  if (chosen.length === 0) {
    onSkip(
      prepared.refs.length === 0
        ? `${event.symbol} has no pool in which it is the base token`
        : `no pool of ${event.symbol} holds trades that could be read`,
    );
    return null;
  }

  const { evidence, ids } = numberKeyed(items, deps.warn);
  const built = buildDraft(
    {
      pools: tradedFirst(chosen),
      demo: deps.config.demoMode,
      match: event.match,
      titleTranslated: event.titleTranslated,
    },
    ids,
  );
  if (!built) {
    onSkip('no sentence of the note could cite its data');
    return null;
  }
  const grounding = checkGrounding(built.draft, evidence);
  if (!grounding.ok) {
    throw new UngroundedNoteError(
      `Who knew note is not grounded:\n${describeIssues(grounding.issues)}`,
    );
  }
  return assembleNote(input, built, evidence);
}
