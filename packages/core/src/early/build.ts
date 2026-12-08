import { type EvidenceDraft, entry, numberKeyed } from '../evidence/draft.ts';
import type { Source } from '../model.ts';
import { checkGrounding, describeIssues, UngroundedNoteError } from '../note/index.ts';
import type { ExplorerPaths } from '../prenews/index.ts';
import { newsCheckItems } from '../silent/evidence.ts';
import { explorerPageUrl } from '../sources/solana/index.ts';
import { noun, present, say, type Tagged } from '../whoknew/say.ts';
import type { EarlierBuy } from './earlier.ts';
import type { EarlyActiveNote } from './model.ts';
import type { Buy, Candidate, PoolRead } from './signal.ts';

export interface BuildInput {
  token: { symbol: string; mint: string; source: Source };
  /** The purchases to report: none of them is in a stored note. */
  candidate: Candidate;
  /** The Angler read: the window, the items the feed held in it, and the request that was made. */
  check: { from: Date; to: Date; count: number; queryUrl: string };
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

interface Group {
  pool: string;
  wallet: string;
  usd: number;
  count: number;
  largest: Buy;
  last: number;
}

type Keyed = { key: string; draft: EvidenceDraft };

const iso = (ms: number) => new Date(ms).toISOString();
const keyed = (key: string, drafts: EvidenceDraft[]): Keyed[] =>
  drafts.map((draft) => ({ key, draft }));

/** What each wallet bought in each pool: the sum and number of its purchases, the largest, the latest. */
function groupBuys(buys: readonly Buy[]): Group[] {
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
  const source: Source = {
    provider: 'coingecko',
    url: page,
    endpoint: read.endpoint,
    fetchedAt: iso(read.to),
  };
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
  const source: Source = {
    provider: 'coingecko',
    url: poolPageUrl(group.pool),
    endpoint: read.endpoint,
    fetchedAt: iso(read.to),
  };
  const tx = (hash: string): Source => ({
    provider: 'solana',
    url: explorerPageUrl(explorer.url, explorer.txPath, hash),
    endpoint: 'solana:explorer/tx',
    fetchedAt: iso(read.to),
  });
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
  const source: Source = {
    provider: 'solana',
    url: explorerPageUrl(explorer.url, explorer.accountPath, wallet),
    endpoint: 'solana:explorer/account',
    fetchedAt: at,
  };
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

function earlierSentence(
  ids: ReadonlyMap<string, string>,
  key: string,
  wallet: string,
  e: EarlierBuy,
) {
  const scope = e.largeOnly ? ' The figure counts large trades only.' : '';
  const window = e.covered
    ? ' The trade data held the whole window.'
    : ' The trade data did not hold the whole window.';
  return say(
    ids,
    `Earlier, wallet [[${wallet}]] was among the largest buyers before the news item [[${key}.title]], published [[${key}.published]]: it bought [[${key}.usd]] in the window [[${key}.window]].${scope}${window}`,
  );
}

const LIMITS =
  'This note covers only the pools that the agent buffers: Coingecko has no wallet stream, so purchases in other pools are not seen. The data does not show who owns the wallets or why they traded.';

/**
 * The note for a watched wallet buying a token with no item in the Angler feed. Every figure is an
 * evidence item with its source. Throws if the draft fails the grounding check, which is a bug and
 * never a note.
 */
export function buildEarlyActive(input: BuildInput): EarlyActiveNote {
  const { token, candidate, check, earlier, at, demo, warn } = input;
  const groups = groupBuys(candidate.buys);
  const wallets = [...new Set(groups.map((group) => group.wallet))];
  const readOf = (pool: string) => candidate.reads.find((read) => read.pool === pool);

  const items: Keyed[] = [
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
    ...newsCheckItems(check, check.count, check.queryUrl, at).map((draft, index) => ({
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
  const { evidence, ids } = numberKeyed(items, warn);

  const poolKey = (pool: string) => `p${candidate.reads.findIndex((read) => read.pool === pool)}`;
  const sentences: (Tagged | undefined)[] = [
    say(ids, 'The Angler feed returned [[check.count]] items for this token in [[check.window]].', {
      brief: true,
    }),
    say(
      ids,
      'Wallets that were among the largest buyers before earlier news items bought this token in a pool the agent buffers.',
      { cite: ['token.symbol'] },
    ),
    ...candidate.reads.map((read, index) =>
      say(
        ids,
        `The trade buffer of the pool [[p${index}.address]] was read for [[p${index}.window]]. ${
          read.covered
            ? 'It covers the whole look-back window.'
            : 'It does not cover the whole look-back window, so purchases before it are not seen.'
        }${read.largeOnly ? ' The buffer holds only the large trades of this pool, so smaller purchases are not seen.' : ''}`,
        { cite: [`p${index}.covered`], brief: true },
      ),
    ),
    ...groups.map((group, index) => {
      const walletKey = `w${wallets.indexOf(group.wallet)}.address`;
      return say(
        ids,
        `Wallet [[${walletKey}]] bought [[g${index}.usd]] in [[g${index}.count]] ${noun(group.count, 'buy')} of at least [[g${index}.min]] each in the pool [[${poolKey(group.pool)}.address]], the latest at [[g${index}.last]]. Its largest purchase was transaction [[g${index}.tx]].`,
      );
    }),
    ...wallets.flatMap((wallet, wi) =>
      (earlier.get(wallet) ?? []).map((e, ei) =>
        earlierSentence(ids, `w${wi}.e${ei}`, `w${wi}.address`, e),
      ),
    ),
    say(ids, LIMITS, { cite: ['check.window'], brief: true }),
  ];
  const tagged = present(sentences);
  const headline = say(ids, '[[token.symbol]]: early buyers are active');
  if (!headline || tagged.length === 0) {
    throw new UngroundedNoteError('Early buyers note has no sentence with a source.');
  }
  const draft = { headline: headline.sentence.text, sentences: tagged.map((t) => t.sentence) };
  const grounding = checkGrounding(draft, evidence);
  if (!grounding.ok) {
    throw new UngroundedNoteError(
      `Early buyers note is not grounded:\n${describeIssues(grounding.issues)}`,
    );
  }
  const first = candidate.buys.reduce((a, b) => (b.at < a.at ? b : a));
  const noted = [
    ...new Set(wallets.flatMap((wallet) => earlier.get(wallet) ?? []).map((e) => e.noteId)),
  ];
  return {
    id: `${token.mint.slice(0, 8)}-${first.txHash.slice(0, 16)}`,
    token: { symbol: token.symbol, mint: token.mint },
    draft,
    brief: tagged.flatMap((t, index) => (t.brief ? [index] : [])),
    evidence,
    txs: candidate.buys.map((buy) => buy.txHash),
    earlier: noted.flatMap((noteId) => {
      const found = [...earlier.values()].flat().find((e) => e.noteId === noteId);
      return found ? [{ noteId, symbol: found.symbol, newsId: found.newsId }] : [];
    }),
    createdAt: at,
    demo,
  };
}
