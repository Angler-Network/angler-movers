import { parseArgs } from 'node:util';
import { type Move, moveSchema } from '@angler-movers/core';
import type { ChannelName } from './adapters/index.ts';

export class UsageError extends Error {
  override name = 'UsageError';
}

export const USAGE = `Usage: movers <command>

  explain <symbol|mint> [--window <1h|6h|24h>] [--force]
                                   explain the current move of a Solana token, in one window;
                                   --force writes a new note even if one is younger than its window
  watch [--once]                   explain every new move, every WATCH_INTERVAL_SEC
  grade                            grade the notes whose hour is over against the pool price
  demo                             the Who knew note of the recorded news item (demo mode, no key)
  whoknew <news-id|token>          what traded before a news item, for a news id or a token
                                   (demo, explain and the whoknew commands print Markdown with --markdown, and when piped)
  whoknew verify <news-id|token>   compute the hash of a stored note again and compare it with the one on chain
  whoknew buyers                   wallets among the largest buyers before more than one news item
  whoknew active                   watched wallets buying a token with no news in the Angler feed
  whoknew backfill [--days <n>] [--max-calls <n>]
                                   write a Who knew note for the news of the last days (30), rank them, stop after n CoinGecko calls
  whoknew watch                    as news arrives, write a Who knew note for each Solana token it names
  follow <wallet>                  also watch the CoinGecko coins a Solana wallet holds
  notes                            list the stored notes
  post <note-id> --to <channel>    post a stored note to telegram or discord
  bot                              answer the personal alerts bot (/watch, /follow, /min, /list, /stop)
  mcp                              serve the tools to an MCP client over stdio
  help                             show this text`;

export type Command =
  | { name: 'explain'; query: string; window?: Move['window']; force?: true; markdown?: true }
  | { name: 'watch'; once: boolean }
  | { name: 'whoknew-watch' }
  | { name: 'whoknew-backfill'; days?: number; maxCalls?: number }
  | { name: 'whoknew-buyers'; markdown: boolean }
  | { name: 'whoknew-active'; markdown: boolean }
  | { name: 'whoknew-verify'; query: string }
  | { name: 'whoknew'; query: string; markdown: boolean }
  | { name: 'grade' }
  | { name: 'demo'; markdown: boolean }
  | { name: 'follow'; wallet: string }
  | { name: 'notes' }
  | { name: 'post'; noteId: string; to: ChannelName }
  | { name: 'bot' }
  | { name: 'mcp' }
  | { name: 'help' };

const CHANNELS: readonly ChannelName[] = ['telegram', 'discord'];

function isChannel(value: string | undefined): value is ChannelName {
  return CHANNELS.some((name) => name === value);
}

function only(positionals: string[], what: string): string {
  const [first, ...rest] = positionals;
  if (!first || rest.length > 0) throw new UsageError(`Give exactly one ${what}.`);
  return first;
}

function positiveInt(value: string, flag: string): number {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1)
    throw new UsageError(`${flag} must be a whole number of 1 or more.`);
  return number;
}

export function parseCommand(argv: string[]): Command {
  let parsed: ReturnType<typeof parse>;
  try {
    parsed = parse(argv);
  } catch (error) {
    throw new UsageError(
      error instanceof Error ? (error.message.split('.')[0] ?? 'Bad arguments') : 'Bad arguments',
    );
  }
  const { values, positionals } = parsed;
  const [name, ...args] = positionals;
  if (!name || name === 'help' || values.help) return { name: 'help' };
  switch (name) {
    case 'explain': {
      const query = only(args, 'symbol or mint');
      const force = {
        ...(values.force === true && { force: true as const }),
        ...(values.markdown === true && { markdown: true as const }),
      };
      if (values.window === undefined) return { name, query, ...force };
      const window = moveSchema.shape.window.safeParse(values.window);
      if (!window.success) throw new UsageError('--window must be one of: 1h, 6h, 24h.');
      return { name, query, window: window.data, ...force };
    }
    case 'follow':
      return { name, wallet: only(args, 'wallet address') };
    case 'watch':
      return { name, once: values.once === true };
    case 'whoknew': {
      if (args[0] === 'verify')
        return { name: 'whoknew-verify', query: only(args.slice(1), 'news id, note id or token') };
      const query = only(args, 'news id or token');
      if (query === 'watch') return { name: 'whoknew-watch' };
      if (query === 'backfill') {
        return {
          name: 'whoknew-backfill',
          ...(values.days !== undefined && { days: positiveInt(values.days, '--days') }),
          ...(values['max-calls'] !== undefined && {
            maxCalls: positiveInt(values['max-calls'], '--max-calls'),
          }),
        };
      }
      if (query === 'buyers') return { name: 'whoknew-buyers', markdown: values.markdown === true };
      return query === 'active'
        ? { name: 'whoknew-active', markdown: values.markdown === true }
        : { name, query, markdown: values.markdown === true };
    }
    case 'demo':
      return { name, markdown: values.markdown === true };
    case 'grade':
    case 'notes':
    case 'bot':
    case 'mcp':
      return { name };
    case 'post': {
      if (!isChannel(values.to))
        throw new UsageError(`--to must be one of: ${CHANNELS.join(', ')}.`);
      return { name, noteId: only(args, 'note id'), to: values.to };
    }
    default:
      throw new UsageError(`Unknown command: ${name}.`);
  }
}

function parse(argv: string[]) {
  return parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      to: { type: 'string' },
      window: { type: 'string' },
      once: { type: 'boolean' },
      days: { type: 'string' },
      'max-calls': { type: 'string' },
      force: { type: 'boolean' },
      markdown: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
}
