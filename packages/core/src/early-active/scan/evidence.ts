import type { Source } from '../../data-model.ts';
import { type EvidenceDraft, entry } from '../../evidence/collect/draft.ts';
import { explorerSource, sourceOf } from '../../evidence/items/source.ts';
import { newsCheckItems } from '../../evidence/silent/evidence.ts';
import type { NewsRequest } from '../../sources/angler/index.ts';
import { explorerPageUrl } from '../../sources/solana/index.ts';
import type { ExplorerPaths } from '../../trades-before-news/index.ts';
import { iso } from '../../util/time.ts';
import type { EarlierBuy } from '../note/earlier.ts';
import type { Buy, Candidate, PoolRead } from './signal.ts';

export interface BuildInput {
  token: { symbol: string; mint: string; source: Source };
  /** The purchases to report: none of them is in a stored note. */
  candidate: Candidate;
  /** The Angler read: the window, the items the feed held in it, and the request that was made. */
  check: { from: Date; to: Date; count: number; request: NewsRequest };
  /** Only buys of at least this many USD are read: the figures count those. */
  minBuyUsd: number;
  /** The earlier events of each wallet, from the stored Who knew notes. */
  earlier: ReadonlyMap<string, readonly EarlierBuy[]>;
  poolPageUrl: (pool: string) => string;
  explorer: ExplorerPaths;
  at: string;
  demo: boolean;
  warn: (message: string) => void;
}

export interface Group {
  pool: string;
  wallet: string;
  usd: number;
  count: number;
  largest: Buy;
  last: number;
}

export type Keyed = { key: string; draft: EvidenceDraft };

const keyed = (key: string, drafts: EvidenceDraft[]): Keyed[] =>
  drafts.map((draft) => ({ key, draft }));

/** What each wallet bought in each pool: the sum and number of its purchases, the largest, the latest. */
export function groupBuys(buys: readonly Buy[]): Group[] {
  const groups = new Map<string, Group>();
  for (const buy of buys) {
    const key = `${buy.wallet}:${buy.pool}`;
    const group = groups.get(key) ?? {
      pool: buy.pool,
      wallet: buy.wallet,
      usd: 0,
      count: 0,
      largest: buy,
      last: buy.at,
    };
    group.usd += buy.usd;
    group.count += 1;
    if (buy.usd > group.largest.usd) group.largest = buy;
    group.last = Math.max(group.last, buy.at);
    groups.set(key, group);
  }
  return [...groups.values()];
}

function poolItems(read: PoolRead, index: number, input: BuildInput): Keyed[] {
  const page = input.poolPageUrl(read.pool);
  const source = sourceOf({ endpoint: read.endpoint, pageUrl: page }, iso(read.to));
  const key = `p${index}`;
  return [
    ...keyed(`${key}.address`, entry('trades', 'Pool', read.pool, 'address', source)),
    ...keyed(
      `${key}.window`,
      entry(
        'trades',
        'Range of the pool trade buffer read for the look-back window',
        `${iso(read.from)} to ${iso(read.to)}`,
        'period',
        source,
      ),
    ),
    ...keyed(
      `${key}.covered`,
      entry(
        'trades',
        'Buffer covers the whole look-back window',
        read.covered ? 'yes' : 'no',
        'text',
        source,
      ),
    ),
  ];
}

function groupItems(group: Group, index: number, read: PoolRead, input: BuildInput): Keyed[] {
  const { explorer, poolPageUrl } = input;
  const source = sourceOf(
    { endpoint: read.endpoint, pageUrl: poolPageUrl(group.pool) },
    iso(read.to),
  );
  const tx = (hash: string) =>
    explorerSource(explorerPageUrl(explorer.url, explorer.txPath, hash), 'tx', iso(read.to));
  const key = `g${index}`;
  const scope = read.largeOnly ? 'large trades only' : 'all trades';
  const label = (what: string) =>
    `${what} by the watched wallet in the look-back window (${scope}, buys of at least ${input.minBuyUsd} USD)`;
  return [
    ...keyed(`${key}.min`, entry('trades', 'Smallest buy counted', input.minBuyUsd, 'usd', source)),
    ...keyed(`${key}.usd`, entry('trades', label('Amount bought'), group.usd, 'usd', source)),
    ...keyed(
      `${key}.count`,
      entry('trades', label('Number of buys'), group.count, 'count', source),
    ),
    ...keyed(
      `${key}.last`,
      entry('trades', label('Time of the latest buy'), iso(group.last), 'time', source),
    ),
    ...keyed(
      `${key}.tx`,
      entry(
        'trades',
        label('Largest buy transaction'),
        group.largest.txHash,
        'address',
        tx(group.largest.txHash),
      ),
    ),
  ];
}

function walletItems(wallet: string, index: number, at: string, { explorer }: BuildInput): Keyed[] {
  const source = explorerSource(
    explorerPageUrl(explorer.url, explorer.accountPath, wallet),
    'account',
    at,
  );
  return keyed(`w${index}.address`, entry('trades', 'Watched wallet', wallet, 'address', source));
}

function earlierItems(entries: readonly EarlierBuy[], wallet: number): Keyed[] {
  return entries.flatMap((earlier, index) => {
    const key = `w${wallet}.e${index}`;
    return [
      { key: `${key}.title`, draft: earlier.title },
      { key: `${key}.published`, draft: earlier.published },
      { key: `${key}.usd`, draft: earlier.usd },
      { key: `${key}.window`, draft: earlier.window },
    ];
  });
}

/** Every evidence item of the note, each under the key its sentences name it by. */
export function evidenceItems(
  input: BuildInput,
  groups: readonly Group[],
  wallets: readonly string[],
): Keyed[] {
  const { token, candidate, check, earlier, at } = input;
  const readOf = (pool: string) => candidate.reads.find((read) => read.pool === pool);
  return [
    {
      key: 'token.symbol',
      draft: {
        kind: 'trades',
        label: 'Token',
        value: token.symbol,
        unit: 'text',
        source: token.source,
      },
    },
    ...newsCheckItems(check, check.count, check.request, at).map((draft, index) => ({
      key: index === 0 ? 'check.window' : 'check.count',
      draft,
    })),
    ...candidate.reads.flatMap((read, index) => poolItems(read, index, input)),
    ...wallets.flatMap((wallet, index) => [
      ...walletItems(wallet, index, at, input),
      ...earlierItems(earlier.get(wallet) ?? [], index),
    ]),
    ...groups.flatMap((group, index) => {
      const read = readOf(group.pool);
      return read ? groupItems(group, index, read, input) : [];
    }),
  ];
}
