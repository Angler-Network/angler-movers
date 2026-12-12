import { ATTRIBUTION_TEXT, renderNote, terminalMoveNote } from '../note/index.ts';
import type { EarlyActiveNote } from './model.ts';

export const EARLY_INTRO =
  'Wallets that were among the largest buyers before more than one news item, buying a token now while the Angler feed holds no item for it. Each entry states what the data shows, the window it covers and its limits.';

export const EARLY_LIMITS =
  'Only pools that the agent buffers are read: CoinGecko has no wallet stream, and the trades route returns only recent trades. The data does not show who owns a wallet or why it traded.';

const EARLY_EMPTY =
  'No watched wallet bought, in a pool the agent buffers, a token with no item in the Angler feed.';

const EARLY_DEMO_EMPTY =
  'Demo mode reads recorded data and keeps no trade buffer, and the recorded news has no wallet that was among the largest buyers before more than one item, so no wallet is watched.';

const EARLY_NONE_WATCHED =
  'No wallet is watched yet. A wallet is watched after it is among the largest buyers before the publication of two news items, and the notes read hold none.';

/** What the page and the markdown say while no note exists, and why: nothing watched, or nothing bought. */
export function earlyEmpty({ watched, demo }: { watched: number; demo: boolean }): string {
  if (watched > 0) return EARLY_EMPTY;
  return demo ? EARLY_DEMO_EMPTY : EARLY_NONE_WATCHED;
}

/** The notes as Markdown for the terminal and for an MCP client: every figure is a link. */
export function earlyActiveMarkdown(
  notes: readonly EarlyActiveNote[],
  options: { coingeckoUrl: string; watched: number; demo: boolean },
): string {
  const lines = [
    '**Early buyers are active**',
    '',
    EARLY_INTRO,
    EARLY_LIMITS,
    '',
    `Watched wallets: ${options.watched}.`,
    '',
  ];
  if (notes.length === 0) lines.push(earlyEmpty(options));
  for (const note of notes) {
    lines.push(
      renderNote(note, 'markdown', { coingeckoUrl: options.coingeckoUrl }),
      ...(note.earlier.length > 0
        ? [`Earlier Who knew notes: ${note.earlier.map((e) => e.noteId).join(', ')}`]
        : []),
      `Early buyers note ${note.id}.`,
      '',
    );
  }
  lines.push(`[${ATTRIBUTION_TEXT}](${options.coingeckoUrl})`);
  return lines.join('\n');
}

/** The notes as text for a terminal: the result first, then each note with plain figures and numbered sources. */
export function earlyActiveTerminal(
  notes: readonly EarlyActiveNote[],
  options: { coingeckoUrl: string; watched: number; demo: boolean },
): string {
  const lines = [
    notes.length === 0
      ? earlyEmpty(options)
      : `${notes.length} watched ${notes.length === 1 ? 'wallet is' : 'wallets are'} buying a token with no item in the Angler feed.`,
    `Watched wallets: ${options.watched}.${options.demo ? ' Demo data: recorded fixtures, not live data.' : ''}`,
    EARLY_LIMITS,
  ];
  for (const note of notes) {
    lines.push(
      '',
      terminalMoveNote(note, options),
      ...(note.earlier.length > 0
        ? [`Earlier Who knew notes: ${note.earlier.map((e) => e.noteId).join(', ')}`]
        : []),
      `Early buyers note ${note.id}.`,
    );
  }
  if (notes.length === 0) lines.push('', `${ATTRIBUTION_TEXT}: ${options.coingeckoUrl}`);
  return lines.join('\n');
}
