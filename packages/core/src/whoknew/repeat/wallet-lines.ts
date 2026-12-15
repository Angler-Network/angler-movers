import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { Config } from '../../config/config.ts';
import type { CoingeckoSource, Sourced } from '../../sources/coingecko/index.ts';
import { isMissing } from '../../sources/coingecko/index.ts';
import { writeFileAtomic } from '../../util/files/atomic-file.ts';
import type { RepeatBuyer } from './repeat-schema.ts';

/** Where a stored figure comes from: the public page, the route without its key, and when it was read. */
const sourceSchema = z.object({
  url: z.httpUrl(),
  endpoint: z.string(),
  fetchedAt: z.iso.datetime(),
});

/**
 * What CoinGecko says about one wallet, stored with its source: its realized profit and loss on
 * Solana over the tokens it traded, and the tokens of its events where it is listed as a top trader.
 */
const walletLineSchema = z.object({
  tokens: z.number().int(),
  realizedUsd: z.number(),
  /** Absent in a line stored before it was kept, and where CoinGecko holds none: the profit is then not shown. */
  unrealizedUsd: z.number().nullable().optional(),
  /** The part of `realizedUsd` that comes from the stablecoin mints of the settings; absent where the token list was not read. */
  stableRealizedUsd: z.number().optional(),
  source: sourceSchema,
  topTraderOf: z.array(
    z.object({
      symbol: z.string(),
      mint: z.string(),
      /** Position in the list CoinGecko returns, 1 first. */
      rank: z.number().int().min(1),
      realizedUsd: z.number().nullable(),
      source: sourceSchema,
    }),
  ),
});
export type WalletLine = z.infer<typeof walletLineSchema>;

const fileSchema = z.record(z.string(), z.unknown());

const sourceOf = (read: Sourced<unknown>, now: Date) => ({
  url: read.pageUrl,
  endpoint: read.endpoint,
  fetchedAt: now.toISOString(),
});

async function readLines(path: string): Promise<Map<string, WalletLine>> {
  const lines = new Map<string, WalletLine>();
  try {
    const raw = fileSchema.parse(JSON.parse(await readFile(path, 'utf8')));
    for (const [wallet, value] of Object.entries(raw)) {
      const line = walletLineSchema.safeParse(value);
      if (line.success) lines.set(wallet, line.data);
    }
  } catch {
    // No file yet, or one that cannot be read: every line is read again.
  }
  return lines;
}

/**
 * The CoinGecko line of each wallet of the list. A wallet costs one call, a token of its events one
 * more (shared by the wallets of that token); the calls of one run stop at `walletLinesMaxCalls`, the
 * wallets first, newest list order. A line is kept `walletLineTtlSec` before it is read again. A wallet
 * whose read fails, or whose route the plan does not answer, gets no line: the page shows none.
 */
export async function walletLines(
  config: Config,
  source: CoingeckoSource,
  buyers: readonly RepeatBuyer[],
  warn: (message: string) => void,
  now: Date = new Date(),
): Promise<Map<string, WalletLine>> {
  const { walletLinesMaxCalls, walletLineTtlSec, walletLinesFile } = config.whoKnew;
  const path = join(config.dataDir, walletLinesFile);
  const stored = await readLines(path);
  const fresh = (line: WalletLine) =>
    now.getTime() - Date.parse(line.source.fetchedAt) < walletLineTtlSec * 1_000;
  const lines = new Map<string, WalletLine>();
  /** Lines whose token reads were all made: a line cut by the call limit is shown but read again next time. */
  const complete = new Set<string>();
  let calls = 0;
  const spend = () => {
    calls += 1;
    return calls <= walletLinesMaxCalls;
  };
  const failed = (what: string, error: unknown) => {
    if (!isMissing(error)) warn(`The CoinGecko ${what} was not read: ${String(error)}`);
  };

  const traders = new Map<string, Awaited<ReturnType<CoingeckoSource['topTraders']>> | undefined>();
  async function tradersOf(mint: string) {
    if (!traders.has(mint)) {
      let read: Awaited<ReturnType<CoingeckoSource['topTraders']>> | undefined;
      if (spend()) {
        try {
          read = await source.topTraders(mint);
        } catch (error) {
          failed(`top traders of ${mint}`, error);
        }
      }
      traders.set(mint, read);
    }
    return traders.get(mint);
  }

  for (const buyer of buyers) {
    const kept = stored.get(buyer.wallet);
    if (kept && fresh(kept)) {
      lines.set(buyer.wallet, kept);
      continue;
    }
    if (!spend()) continue;
    try {
      const pnl = await source.walletPnl(buyer.wallet);
      const { total_tokens, total_realized_pnl_usd, total_unrealized_pnl_usd, token_stats } =
        pnl.data.data.attributes;
      const stable = new Set(config.whoKnew.stableMints);
      const stableRealizedUsd = token_stats
        ?.filter((token) => stable.has(token.address))
        .reduce((sum, token) => sum + (token.realized_pnl_usd ?? 0), 0);
      const topTraderOf: WalletLine['topTraderOf'] = [];
      const seen = new Set<string>();
      let whole = true;
      for (const { mint, symbol } of buyer.events) {
        if (seen.has(mint)) continue;
        seen.add(mint);
        const read = await tradersOf(mint);
        if (!read) whole = false;
        const list = read?.data.data.attributes.traders ?? [];
        const index = list.findIndex((trader) => trader.address === buyer.wallet);
        if (read && index >= 0) {
          topTraderOf.push({
            symbol,
            mint,
            rank: index + 1,
            realizedUsd: list[index]?.realized_pnl_usd ?? null,
            source: sourceOf(read, now),
          });
        }
      }
      lines.set(buyer.wallet, {
        tokens: total_tokens,
        realizedUsd: total_realized_pnl_usd,
        unrealizedUsd: total_unrealized_pnl_usd ?? null,
        ...(stableRealizedUsd !== undefined && { stableRealizedUsd }),
        source: sourceOf(pnl, now),
        topTraderOf,
      });
      if (whole) complete.add(buyer.wallet);
    } catch (error) {
      failed(`profit and loss of wallet ${buyer.wallet}`, error);
    }
  }

  const read = [...lines].filter(
    ([wallet, line]) => complete.has(wallet) && stored.get(wallet) !== line,
  );
  if (read.length > 0) {
    await writeFileAtomic(path, JSON.stringify(Object.fromEntries([...stored, ...read])));
  }
  return lines;
}

/** What the line of a wallet says of its profit, and the limits that go with it. */
export interface PnlText {
  realizedUsd: number;
  unrealizedUsd: number;
  tokens: number;
  /** The share of the realized profit that is stablecoin, when the token list was read and the share reaches the setting. */
  stableShare: number | undefined;
  /** The figure is over `pnlOutsizedRatio` times what the wallet bought in the events: a sign of a router or a bot. */
  outsized: boolean;
}

/**
 * The profit and loss of a wallet for the page, or undefined when CoinGecko gave no unrealized
 * figure: the realized figure alone would read as the whole result, so neither is shown. The figures
 * cover the whole wallet on Solana, not the trades of the events.
 */
/** CoinGecko holds no profit and loss record for the wallet: no token, and nothing realized or unrealized. A line of zeros would read as "it made nothing". */
export const hasNoPnlRecord = (line: WalletLine): boolean =>
  line.tokens === 0 && line.realizedUsd === 0 && (line.unrealizedUsd ?? 0) === 0;

export function pnlText(
  line: WalletLine,
  boughtUsd: number,
  rules: Pick<Config['whoKnew'], 'stableShare' | 'pnlOutsizedRatio'>,
): PnlText | undefined {
  if (line.unrealizedUsd === null || line.unrealizedUsd === undefined || hasNoPnlRecord(line)) {
    return undefined;
  }
  const share =
    line.stableRealizedUsd !== undefined && line.realizedUsd !== 0
      ? line.stableRealizedUsd / line.realizedUsd
      : undefined;
  const largest = Math.max(Math.abs(line.realizedUsd), Math.abs(line.unrealizedUsd));
  return {
    realizedUsd: line.realizedUsd,
    unrealizedUsd: line.unrealizedUsd,
    tokens: line.tokens,
    stableShare: share !== undefined && share >= rules.stableShare ? share : undefined,
    outsized: boughtUsd > 0 && largest > rules.pnlOutsizedRatio * boughtUsd,
  };
}

type Rules = Pick<Config['whoKnew'], 'stableShare' | 'pnlOutsizedRatio'>;

/**
 * Whether the line of a wallet already says it may be a router or a bot: most of its realized
 * profit is stablecoin, or its profit is far over what it bought in the events. Without a line
 * nothing is known, so the wallet is not tagged.
 */
export function isBotLike(line: WalletLine | undefined, boughtUsd: number, rules: Rules): boolean {
  const pnl = line && pnlText(line, boughtUsd, rules);
  return pnl !== undefined && (pnl.stableShare !== undefined || pnl.outsized);
}

/**
 * The wallets that are not bot-like first, and the bot-like ones after them, each group in the order
 * it came in. `boughtUsd` is what the wallet bought in the events the list shows.
 */
export function splitBotLike<T extends { wallet: string }>(
  items: readonly T[],
  lines: ReadonlyMap<string, WalletLine>,
  boughtUsd: (item: T) => number,
  rules: Rules,
): { traders: T[]; bots: T[] } {
  const bots = items.filter((item) => isBotLike(lines.get(item.wallet), boughtUsd(item), rules));
  return { traders: items.filter((item) => !bots.includes(item)), bots };
}

/** The lines kept in the data folder, as they are: no call is made. For a page that tags wallets and must not spend the call budget. */
export const storedWalletLines = (
  config: Pick<Config, 'dataDir' | 'whoKnew'>,
): Promise<Map<string, WalletLine>> =>
  readLines(join(config.dataDir, config.whoKnew.walletLinesFile));
