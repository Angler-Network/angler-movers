import { ATTRIBUTION_TEXT, formatValue } from '../note/index.ts';
import type { RepeatReport } from './repeat.ts';

/** What every view of the list says before it lists anything. */
export const REPEAT_INTRO =
  'Wallets that were among the largest buyers before the publication of more than one news item. This is what the trade data holds: it does not show who owns a wallet or why it bought.';

export const REPEAT_LIMITS =
  'Only pools that the agent buffered or took a snapshot of are read, and the trades route returns only recent trades, so a window may be only partly covered. Each event says whether its window is covered.';

export const REPEAT_EMPTY =
  'No wallet is among the largest buyers before the publication of two news items in the notes read.';

export const WHOLE_WINDOW = 'the trade data holds the whole window';
export const PARTIAL_WINDOW = 'the trade data does not hold the whole window';

export const windowText = (covered: boolean) => (covered ? WHOLE_WINDOW : PARTIAL_WINDOW);

const period = (value: string) => formatValue({ kind: 'trades', value, unit: 'period' });
const time = (value: string) => formatValue({ kind: 'trades', value, unit: 'time' });
const usd = (value: number) => formatValue({ kind: 'trades', value, unit: 'usd' });
const short = (value: string) => formatValue({ kind: 'trades', value, unit: 'address' });

/** The list as Markdown for the terminal and for an MCP client: every wallet and transaction is a link. */
export function repeatMarkdown(report: RepeatReport, options: { coingeckoUrl: string }): string {
  const { buyers, windows } = report;
  const covered = windows.filter((read) => read.covered).length;
  const lines = [
    '**Repeat early buyers**',
    '',
    REPEAT_INTRO,
    REPEAT_LIMITS,
    '',
    `Notes read: ${windows.length}, of which ${covered} hold the whole window of their publication.`,
    ...windows.map(
      (read) =>
        `- ${read.symbol}, news ${read.newsId}, published ${time(read.publishedAt)}, window ${period(read.window)}: ${windowText(read.covered)}`,
    ),
    '',
  ];
  if (buyers.length === 0) lines.push(REPEAT_EMPTY);
  for (const buyer of buyers) {
    lines.push(
      `- [${short(buyer.wallet)}](${buyer.walletUrl}): ${usd(buyer.totalUsd)} before ${buyer.events.length} publications`,
    );
    for (const event of buyer.events) {
      lines.push(
        `  - ${event.symbol}, [${event.newsTitle}](${event.newsUrl}), published ${time(event.publishedAt)}: ${usd(event.usd)}, largest purchase [${short(event.tx)}](${event.txUrl}); window ${period(event.window)}, ${windowText(event.covered)}; note ${event.noteId}`,
      );
    }
  }
  lines.push('', `[${ATTRIBUTION_TEXT}](${options.coingeckoUrl})`);
  return lines.join('\n');
}
