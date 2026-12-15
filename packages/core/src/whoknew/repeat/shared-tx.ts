import { z } from 'zod';
import { formatCount, formatUsd, plural } from '../../note/index.ts';

/** The fields of an event this module reads: a structural subset, so repeat-schema.ts can import it back. */
interface EventLike {
  noteId: string;
  newsId: number;
  mint: string;
  window: string;
  usd: number;
  tx: string;
  txUsd: number;
  txUrl: string;
}

/**
 * One Solana transaction that is the largest purchase of a wallet before more than one news item:
 * the windows of the news items overlap, so the same trade is the evidence under each headline.
 */
export const sharedTransactionSchema = z.object({
  tx: z.string(),
  txUrl: z.httpUrl(),
  txUsd: z.number(),
  /** The notes whose evidence holds the transaction, one for each news item: two or more. */
  noteIds: z.array(z.string()).min(2),
});
export type SharedTransaction = z.infer<typeof sharedTransactionSchema>;

/** The transactions that are the evidence under more than one headline, the most headlines first. */
export function sharedTransactions(events: readonly EventLike[]): SharedTransaction[] {
  const byTx = new Map<string, EventLike[]>();
  for (const event of events) byTx.set(event.tx, [...(byTx.get(event.tx) ?? []), event]);
  return [...byTx.values()]
    .map((group) => {
      const byNews = new Map(group.map((event) => [event.newsId, event]));
      return [...byNews.values()];
    })
    .filter((group) => group.length > 1)
    .map(([first, ...rest]) => ({
      tx: first?.tx ?? '',
      txUrl: first?.txUrl ?? '',
      txUsd: first?.txUsd ?? 0,
      noteIds: [first, ...rest].flatMap((event) => (event ? [event.noteId] : [])),
    }))
    .sort((a, b) => b.noteIds.length - a.noteIds.length || b.txUsd - a.txUsd);
}

/** `from to to` as epoch ms; undefined when the window cannot be read. */
function spanOf(window: string): [number, number] | undefined {
  const [from, to] = window.split(' to ').map((part) => Date.parse(part));
  return from === undefined || to === undefined || Number.isNaN(from) || Number.isNaN(to)
    ? undefined
    : [from, to];
}

/**
 * What a wallet bought over its events, with each trade counted once. The windows of two news items
 * about one token that overlap hold the same trades, so such events are one group, and a group adds
 * only its largest figure: a lower bound of what the group holds, never a sum that counts a trade
 * twice. `folded` is the number of events whose figure the total leaves out.
 */
export function boughtOnce(events: readonly EventLike[]): { usd: number; folded: number } {
  const groups: { mint: string; from: number; to: number; usd: number; size: number }[] = [];
  const spans = events
    .map((event) => ({ event, span: spanOf(event.window) }))
    .sort((a, b) => (a.span?.[0] ?? 0) - (b.span?.[0] ?? 0));
  for (const { event, span } of spans) {
    const group = span
      ? groups.find((g) => g.mint === event.mint && span[0] < g.to && g.from < span[1])
      : undefined;
    if (group && span) {
      group.from = Math.min(group.from, span[0]);
      group.to = Math.max(group.to, span[1]);
      group.usd = Math.max(group.usd, event.usd);
      group.size++;
    } else {
      groups.push({
        mint: event.mint,
        from: span?.[0] ?? 0,
        to: span?.[1] ?? 0,
        usd: event.usd,
        size: 1,
      });
    }
  }
  return {
    usd: groups.reduce((sum, g) => sum + g.usd, 0),
    folded: groups.reduce((sum, g) => sum + g.size - 1, 0),
  };
}

/** The flag of a wallet: "3 headlines · 1 shared transaction". */
export function sharedText(shared: readonly SharedTransaction[]): string {
  const headlines = new Set(shared.flatMap((group) => group.noteIds)).size;
  return `${formatCount(headlines)} ${plural(headlines, 'headline')} · ${formatCount(shared.length)} shared ${plural(shared.length, 'transaction')}`;
}

export const SHARED_TX_LIMITS =
  'One transaction can be the largest purchase before several news items when their time windows overlap. It is one purchase: the total counts it once. One transaction can also hold more than one swap.';

export const BOUGHT_ONCE_NOTE =
  'Where the windows of two news items about one token overlap, they hold the same trades: the total adds only the larger figure of the two, so it is a lower bound and no trade is counted twice.';

/** Why a total is marked: `boughtOnce` folded events whose windows overlap into their largest figure. */
export const LOWER_BOUND_TOTAL =
  'Lower bound: events with overlapping windows are counted once, at the largest figure';

/** The total of a wallet in words: "at least $5.10K" when `boughtOnce` folded events, else the exact sum. */
export const totalText = (buyer: { totalUsd: number; folded: number }) =>
  `${buyer.folded > 0 ? 'at least ' : ''}${formatUsd(buyer.totalUsd)}`;

/**
 * For one note, the transactions of its buyers that are also the largest purchase before other
 * headlines: the signature and how many other headlines. Read from the shared transactions of the
 * repeat early buyers, so the note and the list never disagree.
 */
export function sharedInNote(
  buyers: readonly { shared: readonly SharedTransaction[] }[],
  noteId: string,
): Map<string, number> {
  const others = new Map<string, number>();
  for (const group of buyers.flatMap((buyer) => buyer.shared)) {
    if (group.noteIds.includes(noteId)) {
      others.set(group.tx, Math.max(others.get(group.tx) ?? 0, group.noteIds.length - 1));
    }
  }
  return others;
}

/** The line under a transaction of a note: "Also the largest purchase before 2 other headlines". */
export const alsoSharedText = (others: number) =>
  `Also the largest purchase before ${formatCount(others)} other ${plural(others, 'headline')}`;
