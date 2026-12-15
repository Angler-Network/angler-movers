import { newsTitleText } from '../../arrival/subject/translation.ts';
import type { Config } from '../../config/config.ts';
import type { Evidence } from '../../data-model.ts';
import { formatAddress, formatTime, formatValue } from '../../note/format.ts';
import { ATTRIBUTION_TEXT } from '../../note/render/cited.ts';
import { evidenceById, toPlainText } from '../../note/render/placeholders.ts';
import { clean, sourceBook, table } from '../../note/render/terminal-text.ts';
import { noFlowLine } from '../analysis/no-flow.ts';
import { leadPool, VERDICT_TEXT, type VerdictRules, verdictOf } from '../analysis/verdict.ts';
import { commitView } from '../commit/commit-text.ts';
import type { PoolSummary, WhoKnewNote } from '../note-schema.ts';
import { LIMITS_SENTENCE } from './sentences/build-draft.ts';

/** A figure as the note shows it; a zero amount is "none", never "$0.00". */
function shownFrom(byId: ReadonlyMap<string, Evidence>) {
  return (id: string): string => {
    const item = byId.get(id);
    if (!item) return '-';
    return item.value === 0 && item.unit === 'usd' ? 'none' : formatValue(item);
  };
}

/** The short form of an address item, for a source name. */
const shortOf = (byId: ReadonlyMap<string, Evidence>, id: string) => {
  const value = byId.get(id)?.value;
  return typeof value === 'string' ? formatAddress(value) : id;
};

/** What a cut read holds: the range it covers, named so a reader does not take the whole window for it. */
function partialLine(note: WhoKnewNote, byId: ReadonlyMap<string, Evidence>): string {
  const ranges = (note.summary ?? []).flatMap((pool) => {
    const covers = pool.covers === undefined ? undefined : byId.get(pool.covers);
    return covers ? [formatValue(covers)] : [];
  });
  return ranges.length > 0
    ? `The trade data does not cover the whole period: it covers ${[...new Set(ranges)].join('; ')}.`
    : 'The trade data does not cover the whole period.';
}

/** Who received the token in a buyer's largest purchase, as the web view says it. */
function role(buyer: PoolSummary['buyers'][number], byId: ReadonlyMap<string, Evidence>): string {
  const receiver = buyer.receiver === undefined ? undefined : byId.get(buyer.receiver);
  if (!receiver) return 'signer, receiver not read';
  if (receiver.value === byId.get(buyer.wallet)?.value) return 'signed and received';
  return `received; signed by ${formatValue(byId.get(buyer.wallet) ?? receiver)}`;
}

/**
 * The note as text for a terminal or a model's context: the verdict first, a small table, the buyers
 * before publication, the limits, then the numbered sources. Each figure is a stored item, shown
 * without its URL; the URLs are listed once at the end. The Markdown form keeps every sentence.
 */
export function terminalNote(
  note: WhoKnewNote,
  rules: VerdictRules,
  options: { coingeckoUrl: string; solana?: Config['solana'] },
): string {
  const byId = evidenceById(note.evidence);
  const book = sourceBook(byId);
  const shown = shownFrom(byId);
  const verdict = verdictOf(note, rules);
  const newsItem = note.evidence.find((item) => item.kind === 'news');
  const lines = [
    `${note.token.symbol}  ${verdict ? VERDICT_TEXT[verdict.label] : (noFlowLine(note) ?? 'No trade data')}`,
    `${clean(newsTitleText(note.news))}${book.cite([newsItem?.id])}`,
    `Published ${formatTime(note.news.publishedAt)}${note.demo ? '. Demo data: recorded fixtures, not live data.' : ''}`,
  ];
  if (verdict) {
    lines.push('', `${toPlainText(verdict.text, byId)}${book.cite(verdict.evidence)}`, '');
    lines.push(
      ...table(
        verdict.tiles.map(({ label }) => label),
        [verdict.tiles.map(({ id }) => shown(id))],
      ),
    );
  }
  const pools = (note.summary ?? []).filter((pool) => pool.buyers.length > 0);
  if (pools.length > 0) {
    const several = pools.length > 1;
    lines.push('', 'Buyers before publication');
    lines.push(
      ...table(
        [...(several ? ['Pool'] : []), 'Wallet', 'Bought', 'Sold', 'Largest buy', 'Role'],
        pools.flatMap((pool) =>
          pool.buyers.map((buyer) => {
            const holder =
              buyer.receiver && byId.get(buyer.receiver) ? buyer.receiver : buyer.wallet;
            const signed = byId.get(holder)?.value !== byId.get(buyer.wallet)?.value;
            const poolName = shortOf(byId, pool.pool);
            return [
              ...(several ? [`${poolName}${book.citeAs(pool.pool, `Pool ${poolName}`)}`] : []),
              `${shown(holder)}${book.citeAs(holder, `Wallet ${shortOf(byId, holder)}`)}`,
              shown(buyer.usd),
              buyer.soldUsd ? shown(buyer.soldUsd) : '-',
              `${shown(buyer.txUsd ?? buyer.tx)}${book.citeAs(buyer.tx, `Transaction ${shortOf(byId, buyer.tx)}`)}`,
              `${role(buyer, byId)}${signed ? book.citeAs(buyer.wallet, `Signer ${shortOf(byId, buyer.wallet)}`) : ''}`,
            ];
          }),
        ),
      ),
    );
    const lead = leadPool(note.summary ?? [], byId);
    if (several && lead) {
      lines.push(`  The verdict above counts the pool ${shortOf(byId, lead.pool)}.`);
    }
  }
  const record = options.solana ? commitView(note, options.solana) : undefined;
  if (record) {
    lines.push(
      '',
      `${record.text}${record.url ? book.citeUrl(record.url, 'Memo transaction') : ''}`,
    );
  }
  const covered = (note.summary ?? [])
    .filter((pool) => !pool.empty)
    .every((pool) => pool.covered !== undefined && byId.get(pool.covered)?.value === 'yes');
  lines.push(
    '',
    covered ? 'The trade data covers the whole period.' : partialLine(note, byId),
    LIMITS_SENTENCE,
    '',
    'Sources',
    ...book.list(),
    '',
    `${ATTRIBUTION_TEXT}: ${options.coingeckoUrl}`,
  );
  return lines.join('\n');
}
