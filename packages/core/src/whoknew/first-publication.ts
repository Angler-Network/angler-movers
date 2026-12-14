import type { NewsEvent } from '../arrival/event.ts';
import type { Config } from '../config.ts';
import { entry } from '../evidence/draft.ts';
import { anglerSource, explorerSource } from '../evidence/source.ts';
import { buyerRank, type KeyedDraft } from '../prenews/index.ts';
import { RELATED_ENDPOINT, type RelatedItem } from '../sources/angler/related.ts';
import { citableUrl } from '../sources/angler/schema.ts';
import { explorerPageUrl } from '../sources/solana/index.ts';
import { MS_PER_SEC } from '../time.ts';
import type { FirstPublication, PublicationOutcome } from './model.ts';
import type { Chosen } from './sentences.ts';

/** What a view says for each outcome: the wording of the check, never a claim about what anyone knew. */
export const PUBLICATION_OUTCOME_TEXT: Record<PublicationOutcome, string> = {
  'after-earlier-coverage': 'After earlier coverage',
  inconclusive: 'Inconclusive',
  'no-earlier-coverage': 'No earlier coverage found',
};

/** The related stories as the note read them, or a read that failed: the check is then inconclusive. */
export type RelatedRead = { items: readonly RelatedItem[] } | { failed: true };

type Earlier = RelatedItem & { url: string };

/** The first item Angler groups with the news that came out before it and has a link a reader can open. */
export function earliestEarlier(
  items: readonly RelatedItem[],
  newsId: number,
  publishedAt: string,
): Earlier | undefined {
  const selected = Date.parse(publishedAt);
  let first: Earlier | undefined;
  for (const item of items) {
    const url = citableUrl(item.url);
    const at = Date.parse(item.published_at);
    if (item.id === newsId || url === undefined || at >= selected) continue;
    if (!first || at < Date.parse(first.published_at)) first = { ...item, url };
  }
  return first;
}

/**
 * Where one transaction stands between the earliest coverage found and the selected news. Block
 * times are whole seconds, so times are compared by the second and the same second is inconclusive.
 */
export function publicationOutcome({
  read,
  firstMs,
  txMs,
  selectedMs,
}: {
  read: boolean;
  firstMs: number | undefined;
  txMs: number | undefined;
  selectedMs: number;
}): PublicationOutcome {
  const second = (ms: number) => Math.floor(ms / MS_PER_SEC);
  if (!read || txMs === undefined || second(txMs) >= second(selectedMs)) return 'inconclusive';
  if (firstMs === undefined || second(txMs) < second(firstMs)) return 'no-earlier-coverage';
  return second(txMs) === second(firstMs) ? 'inconclusive' : 'after-earlier-coverage';
}

/** The block time of a buyer's largest buy, from the trades the note stored for its pool. */
const txTime = (pool: Chosen, txHash: string) =>
  pool.trades.trades.find((trade) => trade.tx === txHash)?.at;

const isRead = (read: RelatedRead): read is { items: readonly RelatedItem[] } => 'items' in read;

export interface CheckContext {
  event: Pick<NewsEvent, 'newsId' | 'publishedAt'>;
  at: string;
  config: Pick<Config, 'angler' | 'solana'>;
}

/** The items the check cites: how many related items Angler listed, the earliest earlier one, and the block time of each listed buyer's largest buy. */
export function firstPublicationItems(
  read: RelatedRead,
  pools: readonly Chosen[],
  { event, at, config }: CheckContext,
): KeyedDraft[] {
  if (!isRead(read)) return [];
  const listSource = anglerSource(config.angler.newsPageUrl, at, { endpoint: RELATED_ENDPOINT });
  const keyed = (key: string, drafts: KeyedDraft['draft'][]) =>
    drafts.map((draft) => ({ key, draft }));
  const items = keyed(
    'first.related',
    entry(
      'news',
      'Other items Angler groups with this news as the same story',
      read.items.filter((item) => item.id !== event.newsId).length,
      'count',
      listSource,
    ),
  );
  const first = earliestEarlier(read.items, event.newsId, event.publishedAt);
  if (first) {
    const source = anglerSource(first.url, at, {
      publishedAt: first.published_at,
      endpoint: RELATED_ENDPOINT,
    });
    const label = 'Earliest item Angler groups with this news';
    if (first.title)
      items.push(
        ...keyed('first.title', entry('news', `${label}: title`, first.title, 'text', source)),
      );
    items.push(
      ...keyed(
        'first.published',
        entry('news', `${label}: time published`, first.published_at, 'time', source),
      ),
    );
  }
  const { explorerUrl, explorerTxPath } = config.solana;
  for (const pool of pools) {
    for (const [index, buyer] of pool.flow.analysis.window.largestBuyers.entries()) {
      const ms = txTime(pool, buyer.txHash);
      if (ms === undefined) continue;
      const url = explorerPageUrl(explorerUrl, explorerTxPath, buyer.txHash);
      const label = `${buyerRank(index, pool.flow.windowScope)}: block time of its largest buy`;
      items.push(
        ...keyed(
          `${pool.pool}.buyer.${index}.at`,
          entry('trades', label, new Date(ms).toISOString(), 'time', explorerSource(url, 'tx', at)),
        ),
      );
    }
  }
  return items;
}

/** The check as the note keeps it: evidence ids and one outcome per listed buyer. */
export function firstPublicationSummary(
  read: RelatedRead,
  pools: readonly Chosen[],
  ids: ReadonlyMap<string, string>,
  event: Pick<NewsEvent, 'newsId' | 'publishedAt'>,
): FirstPublication | undefined {
  const published = ids.get('news.published');
  if (!published) return undefined;
  const first = isRead(read)
    ? earliestEarlier(read.items, event.newsId, event.publishedAt)
    : undefined;
  const related = ids.get('first.related');
  const earliest = ids.get('first.published');
  const title = ids.get('first.title');
  const checks: FirstPublication['checks'] = [];
  for (const pool of pools) {
    const poolId = ids.get(`${pool.pool}.address`);
    for (const [index, buyer] of pool.flow.analysis.window.largestBuyers.entries()) {
      const key = (name: string) => ids.get(`${pool.pool}.buyer.${index}.${name}`);
      const wallet = key('wallet');
      const tx = key('tx');
      const at = key('at');
      if (!poolId || !wallet || !tx) continue;
      checks.push({
        pool: poolId,
        wallet,
        tx,
        ...(at && { at }),
        outcome: publicationOutcome({
          read: related !== undefined,
          firstMs: first && earliest ? Date.parse(first.published_at) : undefined,
          txMs: at ? txTime(pool, buyer.txHash) : undefined,
          selectedMs: Date.parse(event.publishedAt),
        }),
      });
    }
  }
  return {
    published,
    ...(related && { related }),
    ...(earliest && { earliest }),
    ...(title && { earliestTitle: title }),
    checks,
  };
}
