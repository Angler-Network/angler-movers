import { walletAddress } from '../util/address.ts';
import { parseTokenInput } from './match.ts';
import type { Subscription } from './subscriptions.ts';
import { START_TEXT } from './text.ts';

export type AlertLimits = { maxTokens: number; maxWallets: number; maxChats: number };

/** What the bot answers, and what happens to the list: `undefined` keeps it, `null` deletes it. */
export type CommandResult = { reply: string; list?: Subscription | null };

const EMPTY = (now: Date): Subscription => ({
  tokens: [],
  wallets: [],
  minPct: 0,
  since: now.toISOString(),
});

function listText(list: Subscription | undefined): string {
  if (!list || (list.tokens.length === 0 && list.wallets.length === 0)) {
    return 'Your list is empty. Send /watch <token> or /follow <wallet>.';
  }
  return [
    `Tokens: ${list.tokens.length > 0 ? list.tokens.join(', ') : 'none'}`,
    `Wallets: ${list.wallets.length > 0 ? list.wallets.join('\n') : 'none'}`,
    `Smallest move: ${list.minPct}%`,
  ].join('\n');
}

/** `/watch@name arg` as the command and its argument; undefined for a text that is not a command. */
function split(text: string): { command: string; arg: string } | undefined {
  const match = /^\/([A-Za-z]+)(?:@\w+)?(?:\s+([\s\S]*))?$/.exec(text.trim());
  return match?.[1] ? { command: match[1].toLowerCase(), arg: (match[2] ?? '').trim() } : undefined;
}

/**
 * Runs one message of a chat against its list. The list is the one stored for the chat, or undefined
 * when it has none. A new list is made by the first /watch or /follow, and refused past `maxChats`.
 */
export function runCommand(
  text: string,
  current: Subscription | undefined,
  chats: number,
  limits: AlertLimits,
  now: Date,
): CommandResult {
  const parsed = split(text);
  if (!parsed) return { reply: START_TEXT };
  const { command, arg } = parsed;
  const list = current ?? EMPTY(now);
  const refuseNew =
    current === undefined && chats >= limits.maxChats
      ? { reply: 'The bot has reached its limit of chats. Try again later.' }
      : undefined;

  switch (command) {
    case 'start':
    case 'help':
      return { reply: START_TEXT };
    case 'list':
      return { reply: listText(current) };
    case 'stop':
      return { reply: 'Stopped. Your list is deleted. Send /watch to start again.', list: null };
    case 'watch': {
      const token = parseTokenInput(arg);
      if (!token) return { reply: 'Send /watch with a token symbol or a mint address.' };
      if (refuseNew) return refuseNew;
      if (list.tokens.some((t) => t.toLowerCase() === token.toLowerCase())) {
        return { reply: `You already watch ${token}.` };
      }
      if (list.tokens.length >= limits.maxTokens) {
        return {
          reply: `You can watch ${limits.maxTokens} tokens at most. Remove one with /unwatch.`,
        };
      }
      return {
        reply: `Watching ${token}. A symbol matches every token with that symbol; a mint address matches one.`,
        list: { ...list, tokens: [...list.tokens, token] },
      };
    }
    case 'unwatch': {
      const token = parseTokenInput(arg);
      const kept = list.tokens.filter((t) => t.toLowerCase() !== token?.toLowerCase());
      if (!token || kept.length === list.tokens.length) {
        return { reply: 'That token is not on your list. Send /list to see it.' };
      }
      return { reply: `Stopped watching ${token}.`, list: { ...list, tokens: kept } };
    }
    case 'follow': {
      if (!walletAddress.safeParse(arg).success) {
        return { reply: 'Send /follow with a Solana wallet address.' };
      }
      if (refuseNew) return refuseNew;
      if (list.wallets.includes(arg)) return { reply: 'You already follow that wallet.' };
      if (list.wallets.length >= limits.maxWallets) {
        return {
          reply: `You can follow ${limits.maxWallets} wallets at most. Remove one with /unfollow.`,
        };
      }
      return {
        reply:
          'Following that wallet. I tell you when it was among the largest buyers before news about a token.',
        list: { ...list, wallets: [...list.wallets, arg] },
      };
    }
    case 'unfollow': {
      const kept = list.wallets.filter((wallet) => wallet !== arg);
      if (kept.length === list.wallets.length) {
        return { reply: 'That wallet is not on your list. Send /list to see it.' };
      }
      return { reply: 'Stopped following that wallet.', list: { ...list, wallets: kept } };
    }
    case 'min': {
      const pct = Number(arg);
      if (arg === '' || !Number.isFinite(pct) || pct < 0) {
        return { reply: 'Send /min with a number of percent, for example /min 10.' };
      }
      if (refuseNew) return refuseNew;
      return {
        reply: `I send a move note when the change is at least ${pct}%, up or down.`,
        list: { ...list, minPct: pct },
      };
    }
    default:
      return { reply: START_TEXT };
  }
}
