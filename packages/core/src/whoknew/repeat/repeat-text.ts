import { newsTitleText } from '../../arrival/subject/translation.ts';
import {
  ATTRIBUTION_TEXT,
  formatAddress,
  formatCount,
  formatPeriod,
  formatTime,
  formatUsd,
  plural,
} from '../../note/index.ts';
import { sourceBook, table } from '../../note/render/terminal-text.ts';
import { eventTitles, type RepeatEvent, type RepeatReport } from './repeat-schema.ts';
import { sharedText, totalText } from './shared-tx.ts';

/** What every view of the list says before it lists anything. */
export const REPEAT_INTRO =
  'Wallets that were among the largest buyers before the publication of more than one news item. A wallet that sold as much as it bought, or more, in a window is not a buyer in it. This is what the trade data holds: it does not show who owns a wallet or why it bought.';

export const REPEAT_LIMITS =
  'A wallet is the one that received the token in its largest transaction where the note read it; else it is the signer of the transaction, which the list marks. Each window is read from the CoinGecko trades range route for the top pools of the token. Each event says whether its window is covered. A wallet that is among the largest buyers before many unrelated tokens may be a router or a bot wallet, not one trader: each wallet shows how many distinct tokens it bought before news.';

/** The one line a view puts at the top; REPEAT_INTRO and REPEAT_LIMITS are the method behind it. */
export const REPEAT_LIMITS_SHORT =
  'This shows trades, not who owns a wallet or why it bought. A wallet that is a top buyer before many tokens may be a router or a bot.';

/** What a view says about the track record column: the method and its limits, in the words of the notes. */
export const TRACK_METHOD =
  'Bought before news: in how many notes the wallet was a top net buyer before the publication (N), and in how many of those the pool price rose in the hour after it (K). A note whose price after is not complete is not counted. The rate K/N shows from three notes. It counts what the data holds: a price that followed a purchase does not show that the wallet knew anything, the hour is one window, and a few notes are a small sample. A wallet that buys and sells a lot in the same windows, or before many tokens, reads as a likely market maker or bot and is listed apart.';

/** "bought before news 4 times, price followed 3 of 4 (75%)": N is always shown, the rate only when the track record has one. */
export function trackText(track: { n: number; k: number; rate: number | null }): string {
  const rate = track.rate === null ? '' : ` (${Math.round(track.rate * 100)}%)`;
  return `bought before news ${track.n} ${plural(track.n, 'time')}, price followed ${track.k} of ${track.n}${rate}`;
}

export const REPEAT_EMPTY =
  'No wallet is among the largest buyers before the publication of two news items in the notes read.';

/** What the list page says to a visitor while it holds no note. */
export const WHOKNEW_EMPTY =
  "This page lists what traded in a token's top pools before a news item about it was published, with the time window the trade data covers. It holds no note now. News about a Solana token is rare in the feed: most news items name a coin that is not on Solana, or name a token in passing. The agent reads the news as it arrives and writes a note here for each such item, so this page can stay empty for hours.";

export const REPEAT_TOTAL =
  'The total is the sum of the event figures, each a sum of the figures in the linked Who knew note. Where the windows of two news items about one token overlap, they hold the same trades: the total adds only the larger figure, so no trade is counted twice.';

export const LARGE_TRADES_ONLY =
  'large trades only: the figure is a lower bound, because smaller trades are not in the data';

export const SIGNER_ONLY =
  'signer of the transaction: the note did not read which wallet received the token';

export const WHOLE_WINDOW = 'the trade data holds the whole window';
export const PARTIAL_WINDOW = 'the trade data does not hold the whole window';

export const windowText = (covered: boolean) => (covered ? WHOLE_WINDOW : PARTIAL_WINDOW);

export const newsItems = (count: number) => `${formatCount(count)} news items`;

export const tokensText = (count: number) => `${formatCount(count)} ${plural(count, 'token')}`;

/** Where a link to the Who knew note would stand, for an event whose note an earlier version wrote. */
export const EARLIER_NOTE = 'the note text is hidden because the rules for notes changed';

/**
 * The older notes the list did not read: those of an earlier version that would not be written
 * again or whose text is hidden and cannot be checked. `olderTotal` is every older stored note.
 */
export const olderNotRead = (report: Pick<RepeatReport, 'earlierRead'>, olderTotal: number) =>
  Math.max(0, olderTotal - report.earlierRead);

/** The words after the amount of an event, so no view shows a lower bound as an exact figure. */
export const amountQualifier = (event: Pick<RepeatEvent, 'largeTradesOnly' | 'signerOnly'>) =>
  `${event.largeTradesOnly ? ` (${LARGE_TRADES_ONLY})` : ''}${event.signerOnly ? ` (${SIGNER_ONLY})` : ''}`;

/** What the same wallet sold in the window of an event, so a buyer is never shown without its sells. */
export const soldText = (event: Pick<RepeatEvent, 'soldUsd' | 'soldCount'>) =>
  event.soldUsd === undefined || event.soldCount === undefined
    ? 'the note holds no figure for what it sold in the window'
    : event.soldCount === 0
      ? 'the same wallet made no sell in the window'
      : `the same wallet sold ${formatUsd(event.soldUsd)} in ${event.soldCount} sell ${plural(event.soldCount, 'trade')} in the window`;

export const windowsNote = (report: Pick<RepeatReport, 'notesRead' | 'windowsOmitted'>) =>
  report.windowsOmitted > 0
    ? `${report.windowsOmitted} more ${plural(report.windowsOmitted, 'note')} read, not listed.`
    : '';

/** The finding of the list, in one line: the first thing a reader of a terminal sees. */
export function repeatHeadline(report: Pick<RepeatReport, 'buyers' | 'notesRead'>): string {
  const count = report.buyers.length;
  return count === 0
    ? REPEAT_EMPTY
    : `${formatCount(count)} ${plural(count, 'wallet')} ${count === 1 ? 'was' : 'were'} among the largest buyers before more than one news item, in ${formatCount(report.notesRead)} ${plural(report.notesRead, 'note')} read.`;
}

/**
 * The list as text for a terminal: the finding first, a table of the wallets and one of their
 * events, the limits in a line, then the numbered sources. The Markdown form keeps every sentence.
 */
export function repeatTerminal(report: RepeatReport, options: { coingeckoUrl: string }): string {
  const book = sourceBook(new Map());
  const covered = report.windows.filter((read) => read.covered).length;
  const lines = [
    repeatHeadline(report),
    ...(report.demo ? ['Demo data: recorded fixtures, not live data.'] : []),
    `Windows that hold the whole period before publication: ${covered} of ${report.windows.length} listed. ${windowsNote(report)}`.trim(),
  ];
  if (report.buyers.length > 0) {
    lines.push(
      '',
      ...table(
        ['Wallet', 'Total', 'News items', 'Tokens'],
        report.buyers.map((buyer) => [
          `${formatAddress(buyer.wallet)}${book.citeUrl(buyer.walletUrl, `Wallet ${formatAddress(buyer.wallet)}`)}`,
          totalText(buyer),
          String(buyer.newsCount),
          String(buyer.tokenCount),
        ]),
      ),
      '',
      'Events',
      ...table(
        ['Wallet', 'Token', 'Published', 'Bought', 'Sold', 'Largest buy', 'Window'],
        report.buyers.flatMap((buyer) =>
          buyer.events.map((event) => {
            const [source] = event.usdSources;
            return [
              formatAddress(buyer.wallet),
              event.symbol,
              formatTime(event.publishedAt),
              `${formatUsd(event.usd)}${source ? book.citeUrl(source, `Pool figures of ${event.symbol}, ${formatTime(event.publishedAt)}`) : ''}${event.largeTradesOnly || event.signerOnly ? '*' : ''}`,
              event.soldUsd === undefined ? '-' : formatUsd(event.soldUsd),
              `${formatUsd(event.txUsd)}${book.citeUrl(event.txUrl, `Transaction ${formatAddress(event.tx)}`)}`,
              event.covered ? 'whole' : 'partial',
            ];
          }),
        ),
      ),
    );
    if (
      report.buyers.some((buyer) => buyer.events.some((e) => e.largeTradesOnly || e.signerOnly))
    ) {
      lines.push(`  * ${LARGE_TRADES_ONLY}, or ${SIGNER_ONLY}.`);
    }
  }
  const sources = book.list();
  lines.push(
    '',
    REPEAT_LIMITS_SHORT,
    ...(sources.length > 0 ? ['', 'Sources', ...sources] : []),
    '',
    `${ATTRIBUTION_TEXT}: ${options.coingeckoUrl}`,
  );
  return lines.join('\n');
}

/** The list as Markdown for the terminal and for an MCP client: every wallet, amount and transaction is a link. */
export function repeatMarkdown(report: RepeatReport, options: { coingeckoUrl: string }): string {
  const { buyers, windows } = report;
  const covered = windows.filter((read) => read.covered).length;
  const lines = [
    '**Repeat early buyers**',
    '',
    REPEAT_INTRO,
    REPEAT_LIMITS,
    ...(report.demo ? ['This is recorded demo data, not live data.'] : []),
    '',
    `Notes read: ${report.notesRead}${report.earlierRead > 0 ? `, of which ${report.earlierRead} written by an earlier version (their figures are stored items; their text is hidden)` : ''}. Listed below: ${windows.length}, of which ${covered} hold the whole window of their publication. ${windowsNote(report)}`.trim(),
    ...windows.map(
      (read) =>
        `- ${read.symbol}, news ${read.newsId}, published ${formatTime(read.publishedAt)}, window ${formatPeriod(read.window)}: ${windowText(read.covered)}`,
    ),
    '',
  ];
  if (buyers.length === 0) lines.push(REPEAT_EMPTY);
  else lines.push(REPEAT_TOTAL, '');
  for (const buyer of buyers) {
    lines.push(
      `- [${formatAddress(buyer.wallet)}](${buyer.walletUrl}): ${totalText(buyer)} in total, before ${newsItems(buyer.newsCount)}, ${tokensText(buyer.tokenCount)}`,
    );
    for (const group of buyer.shared) {
      lines.push(
        `  - ${sharedText([group])}: [${formatAddress(group.tx)}](${group.txUrl}) (${formatUsd(group.txUsd)}) is the largest purchase before each; it is one purchase, counted once in the total`,
      );
    }
    for (const event of buyer.events) {
      const [source] = event.usdSources;
      lines.push(
        `  - ${event.symbol}, [${newsTitleText(eventTitles(event))}](${event.newsUrl}), published ${formatTime(event.publishedAt)}: [${formatUsd(event.usd)}](${source})${amountQualifier(event)}; largest transaction ${formatUsd(event.txUsd)}, [${formatAddress(event.tx)}](${event.txUrl}); ${soldText(event)}; window ${formatPeriod(event.window)}, ${windowText(event.covered)}; ${event.earlier ? EARLIER_NOTE : `note ${event.noteId}`}`,
      );
    }
  }
  lines.push('', `[${ATTRIBUTION_TEXT}](${options.coingeckoUrl})`);
  return lines.join('\n');
}
