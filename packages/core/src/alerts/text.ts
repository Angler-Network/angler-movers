import type { AlertReason } from './match.ts';

/** The commands of the bot, in the order the help lists them. The alerts page shows the same list. */
export const ALERT_COMMANDS = [
  { command: '/watch <token>', text: 'Watch a token. Give its symbol or its mint address.' },
  { command: '/unwatch <token>', text: 'Stop watching a token.' },
  { command: '/follow <wallet>', text: 'Follow a Solana wallet address.' },
  { command: '/unfollow <wallet>', text: 'Stop following a wallet.' },
  {
    command: '/min <pct>',
    text: 'The smallest move to send, in percent, up or down. The default is 0.',
  },
  { command: '/list', text: 'Show what you watch now.' },
  { command: '/stop', text: 'Stop all alerts and delete your list.' },
] as const;

export const ALERT_RULES = [
  'A move note is sent when a token you watch moved at least your minimum.',
  'A Who knew note is sent when a token you watch has one, or when a wallet you follow was among the largest buyers before the news.',
  'A followed wallet in an alert means "bought before the news" and nothing more. The note shows the trades, the window they cover and their limits.',
] as const;

/** The text of /start and /help. */
export const START_TEXT = [
  'Angler Movers alerts.',
  'I send you only the notes that match your list. Each message is short and links to the full note.',
  ...ALERT_RULES,
  ALERT_COMMANDS.map(({ command, text }) => `${command}\n${text}`).join('\n'),
].join('\n\n');

const short = (wallet: string) => `${wallet.slice(0, 4)}…${wallet.slice(-4)}`;

/** One reason in words, for the line that opens an alert. */
export function reasonText(reason: AlertReason): string {
  switch (reason.kind) {
    case 'token':
      return `you watch ${reason.symbol}`;
    case 'move':
      return `its move of ${reason.changePct >= 0 ? '+' : ''}${reason.changePct.toFixed(1)}% is at least your minimum of ${reason.minPct}%`;
    case 'wallet':
      return `the wallet ${short(reason.wallet)} that you follow was among the largest buyers before the news`;
  }
}
