import type { Config } from '../../config/config.ts';
import type { Evidence } from '../../data-model.ts';
import { entry, numberKeyed } from '../../evidence/collect/draft.ts';
import { anglerSource, explorerSource } from '../../evidence/items/source.ts';
import { RELATED_ENDPOINT, type RelatedItem } from '../../sources/angler/related.ts';
import { citableUrl } from '../../sources/angler/schema.ts';
import { MS_PER_SEC } from '../../util/time.ts';
import type { FirstPublication, PublicationOutcome, WhoKnewNote } from '../note-schema.ts';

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

const isRead = (read: RelatedRead): read is { items: readonly RelatedItem[] } => 'items' in read;

const idNumber = (id: string) => Number(id.slice(1));
const TX_LABEL = /: largest buy transaction$/;

export interface CheckContext {
  /** The time of the read, for the sources of the items it adds. */
  at: string;
  config: Pick<Config, 'angler'>;
  warn: (message: string) => void;
}

type Draft = { key: string; draft: Omit<Evidence, 'id'> };

/**
 * The note with the first publication check added, and nothing else changed: the items it cites
 * (how many items Angler groups with the news, the earliest earlier one, the block time of each
 * listed buyer's largest buy) are added after the stored ones. A written note and a stored one
 * get the same check.
 */
export function withFirstPublication(
  note: WhoKnewNote,
  read: RelatedRead,
  { at, config, warn }: CheckContext,
): WhoKnewNote {
  const byId = new Map(note.evidence.map((item) => [item.id, item]));
  const drafts: Draft[] = [];
  const add = (key: string, made: Omit<Evidence, 'id'>[]) =>
    drafts.push(...made.map((draft) => ({ key, draft })));

  const published = note.evidence.find(
    (item) => item.kind === 'news' && item.unit === 'time' && item.value === note.news.publishedAt,
  )?.id;
  if (!published) {
    add(
      'published',
      entry(
        'news',
        'Time the news was published',
        note.news.publishedAt,
        'time',
        anglerSource(note.news.url, at, { publishedAt: note.news.publishedAt }),
      ),
    );
  }
  const first = isRead(read)
    ? earliestEarlier(read.items, note.news.id, note.news.publishedAt)
    : undefined;
  if (isRead(read)) {
    const others = read.items.filter((item) => item.id !== note.news.id).length;
    const listSource = anglerSource(config.angler.newsPageUrl, at, { endpoint: RELATED_ENDPOINT });
    add(
      'related',
      entry(
        'news',
        'Other items Angler groups with this news as the same story',
        others,
        'count',
        listSource,
      ),
    );
  }
  if (first) {
    const source = anglerSource(first.url, at, {
      publishedAt: first.published_at,
      endpoint: RELATED_ENDPOINT,
    });
    const label = 'Earliest item Angler groups with this news';
    if (first.title) add('title', entry('news', `${label}: title`, first.title, 'text', source));
    add('earliest', entry('news', `${label}: time published`, first.published_at, 'time', source));
  }

  const rows: { pool: string; wallet: string; tx: string; ms: number | undefined }[] = [];
  for (const pool of note.summary ?? []) {
    const trades = note.trades?.find((stored) => stored.pool === pool.pool)?.trades ?? [];
    for (const buyer of pool.buyers) {
      const tx = byId.get(buyer.tx);
      const ms = trades.find((trade) => trade.tx === tx?.value)?.at;
      const row = rows.push({ pool: pool.pool, wallet: buyer.wallet, tx: buyer.tx, ms }) - 1;
      if (!tx || ms === undefined) continue;
      const label = TX_LABEL.test(tx.label)
        ? tx.label.replace(TX_LABEL, ': block time of its largest buy')
        : 'Block time of a largest buy before publication';
      add(
        `at.${row}`,
        entry(
          'trades',
          label,
          new Date(ms).toISOString(),
          'time',
          explorerSource(tx.source.url, 'tx', at),
        ),
      );
    }
  }

  const next = Math.max(0, ...note.evidence.map((item) => idNumber(item.id)));
  const numbered = numberKeyed(drafts, warn);
  const shift = (id: string) => `e${next + idNumber(id)}`;
  const id = (key: string) => {
    const found = numbered.ids.get(key);
    return found && shift(found);
  };
  const related = id('related');
  const earliest = id('earliest');
  const title = id('title');
  const check: FirstPublication = {
    published: published ?? id('published') ?? '',
    ...(related && { related }),
    ...(earliest && { earliest }),
    ...(title && { earliestTitle: title }),
    checks: rows.map((row, index) => {
      const time = id(`at.${index}`);
      return {
        pool: row.pool,
        wallet: row.wallet,
        tx: row.tx,
        ...(time && { at: time }),
        outcome: publicationOutcome({
          read: related !== undefined,
          firstMs: first && earliest ? Date.parse(first.published_at) : undefined,
          txMs: time ? row.ms : undefined,
          selectedMs: Date.parse(note.news.publishedAt),
        }),
      };
    }),
  };
  if (!check.published) return note;
  return {
    ...note,
    firstPublication: check,
    evidence: [
      ...note.evidence,
      ...numbered.evidence.map((item) => ({ ...item, id: shift(item.id) })),
    ],
  };
}
