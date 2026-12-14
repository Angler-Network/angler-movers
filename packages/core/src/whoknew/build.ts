import type { NewsEvent } from '../arrival/event.ts';
import { foreignTitle, ownTitle } from '../arrival/translation.ts';
import { errorName } from '../error-name.ts';
import { topPools } from '../evidence/coingecko-items.ts';
import { numberKeyed } from '../evidence/draft.ts';
import { checkGrounding, describeIssues, UngroundedNoteError } from '../note/index.ts';
import type { KeyedDraft } from '../prenews/index.ts';
import { NOTE_FORMATS } from '../store/format.ts';
import { iso, MS_PER_SEC } from '../time.ts';
import {
  firstPublicationItems,
  firstPublicationSummary,
  type RelatedRead,
} from './first-publication.ts';
import { type WhoKnewNote, whoKnewNoteId } from './model.ts';
import {
  type BuildDeps,
  type NoteInput,
  newsItems,
  type Prepared,
  poolEvidence,
  tokenItem,
} from './pool-evidence.ts';
import { type BuiltDraft, buildDraft, type Chosen } from './sentences.ts';
import { leadPool } from './verdict.ts';

export type { BuildDeps, Prepared } from './pool-evidence.ts';

export async function prepare(event: NewsEvent, { config, source }: BuildDeps): Promise<Prepared> {
  const pools = await source.tokenPools(event.mint, { withToken: true });
  const refs = topPools(pools.data.data, event.mint, config.prenews.poolsPerToken).map((pool) => ({
    pool: pool.attributes.address,
    mint: event.mint,
  }));
  const image = pools.data.included?.find((token) => token.attributes.address === event.mint)
    ?.attributes.image_url;
  return {
    refs,
    tokenPage: { url: pools.pageUrl, endpoint: pools.endpoint },
    ...(image && { image }),
  };
}

/** Pools with trades come first: an empty pool is one line and belongs below them. */
function tradedFirst(chosen: readonly Chosen[]): Chosen[] {
  const empty = ({ flow }: Chosen) =>
    flow.analysis.window.buyCount + flow.analysis.window.sellCount > 0 ? 0 : 1;
  return [...chosen].sort((a, b) => empty(a) - empty(b));
}

function assembleNote(
  { event, deps, at, prepared }: NoteInput,
  built: BuiltDraft,
  evidence: WhoKnewNote['evidence'],
  chart: WhoKnewNote['chart'],
  trades: NonNullable<WhoKnewNote['trades']>,
  firstPublication: WhoKnewNote['firstPublication'],
): WhoKnewNote {
  const { draft, summary, brief, why, afterParts } = built;
  const foreign = foreignTitle(event);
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
      ...(foreign && { language: foreign.language }),
      ...(foreign?.summary && { summary: foreign.summary }),
      ...ownTitle(event),
    },
    token: {
      symbol: event.symbol,
      mint: event.mint,
      ...(prepared.image && { image: prepared.image }),
    },
    draft,
    summary,
    ...(chart && { chart }),
    trades,
    ...(why && { why }),
    brief,
    ...(firstPublication && { firstPublication }),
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

/** The items Angler groups with the news, or a failed read; undefined when they cannot be read here. */
async function readRelated(event: NewsEvent, deps: BuildDeps): Promise<RelatedRead | undefined> {
  if (!deps.related) return undefined;
  try {
    const items = await deps.related.related(event.newsId);
    return items && { items };
  } catch (error) {
    deps.warn(`whoknew: related stories of news ${event.newsId} not read: ${errorName(error)}`);
    return { failed: true };
  }
}

/**
 * The note for one news event, from the trades of its pools in the range before the publication.
 * Null when no pool has trade data: a note with nothing to show is not written, and `onSkip` is
 * told why. Throws if the draft fails the grounding check, which is a bug and never a note.
 */
export async function finish(
  event: NewsEvent,
  prepared: Prepared,
  deps: BuildDeps,
  onSkip: (reason: string) => void = () => undefined,
): Promise<WhoKnewNote | null> {
  const nowMs = deps.now();
  const input: NoteInput = {
    event,
    prepared,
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

  const related = await readRelated(event, deps);
  const check = { event, at: input.at, config: deps.config };
  if (related) items.push(...firstPublicationItems(related, chosen, check));
  const { evidence, ids } = numberKeyed(items, deps.warn);
  const ordered = tradedFirst(chosen);
  const built = buildDraft(
    {
      pools: ordered,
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
  const leadId = leadPool(built.summary, new Map(evidence.map((item) => [item.id, item])))?.pool;
  const lead = ordered.find((pool) => ids.get(`${pool.pool}.address`) === leadId);
  return assembleNote(
    input,
    built,
    evidence,
    lead && leadId ? { pool: leadId, ...lead.chart } : undefined,
    ordered.flatMap(({ pool, trades }) => {
      const id = ids.get(`${pool}.address`);
      return id ? [{ pool: id, ...trades }] : [];
    }),
    related && firstPublicationSummary(related, ordered, ids, event),
  );
}
