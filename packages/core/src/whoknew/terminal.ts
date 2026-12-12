import type { Evidence } from '../model.ts';
import { ATTRIBUTION_TEXT, citedSources } from '../note/cited.ts';
import { formatAddress, formatTime, formatValue } from '../note/format.ts';
import { evidenceById, toPlainText } from '../note/placeholders.ts';
import type { PoolSummary, WhoKnewNote } from './model.ts';
import { noFlowLine } from './no-flow.ts';
import { LIMITS_SENTENCE } from './sentences.ts';
import { leadPool, VERDICT_TEXT, type VerdictRules, verdictOf } from './verdict.ts';

/** News text comes from third parties: a control character in a title must not reach a terminal. */
const clean = (text: string) => text.replace(/\p{Cc}/gu, ' ');

/** Sources in the order they are first cited; a figure line ends with `[n]` for each page it rests on. */
function sourceBook(byId: ReadonlyMap<string, Evidence>) {
  const urls: { url: string; name: string }[] = [];
  return {
    cite(ids: readonly (string | undefined)[]): string {
      const marks = citedSources(
        ids.filter((id) => id !== undefined),
        byId,
      ).map(({ url, name }) => {
        let at = urls.findIndex((known) => known.url === url);
        if (at < 0) at = urls.push({ url, name }) - 1;
        return `[${at + 1}]`;
      });
      return marks.length > 0 ? ` ${marks.join('')}` : '';
    },
    /** One page under a name that says what it is: a wallet, its signer, a transaction, a pool. */
    citeAs(id: string | undefined, name: string): string {
      const source = id === undefined ? undefined : byId.get(id)?.source;
      if (!source) return '';
      const at = urls.findIndex((known) => known.url === source.url);
      if (at < 0) return ` [${urls.push({ url: source.url, name })}]`;
      const known = urls[at];
      if (known) known.name = name;
      return ` [${at + 1}]`;
    },
    list: () => urls.map(({ url, name }, at) => `  [${at + 1}] ${name}: ${url}`),
  };
}

function table(head: readonly string[], rows: readonly (readonly string[])[]): string[] {
  const widths = head.map((title, at) =>
    Math.max(title.length, ...rows.map((row) => row[at]?.length ?? 0)),
  );
  const line = (cells: readonly string[]) =>
    `  ${cells.map((cell, at) => cell.padEnd(widths[at] ?? 0)).join('  ')}`.trimEnd();
  return [line(head), ...rows.map(line)];
}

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
  options: { coingeckoUrl: string },
): string {
  const byId = evidenceById(note.evidence);
  const book = sourceBook(byId);
  const shown = shownFrom(byId);
  const verdict = verdictOf(note, rules);
  const newsItem = note.evidence.find((item) => item.kind === 'news');
  const lines = [
    `${note.token.symbol}  ${verdict ? VERDICT_TEXT[verdict.label] : (noFlowLine(note) ?? 'No trade data')}`,
    `${clean(note.news.title)}${book.cite([newsItem?.id])}`,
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
  const covered = (note.summary ?? [])
    .filter((pool) => !pool.empty)
    .every((pool) => pool.covered !== undefined && byId.get(pool.covered)?.value === 'yes');
  lines.push(
    '',
    covered
      ? 'The trade data covers the whole period.'
      : 'The trade data does not cover the whole period.',
    LIMITS_SENTENCE,
    '',
    'Sources',
    ...book.list(),
    '',
    `${ATTRIBUTION_TEXT}: ${options.coingeckoUrl}`,
  );
  return lines.join('\n');
}
