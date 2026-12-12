import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { writeFileAtomic } from '../atomic-file.ts';
import type { Config } from '../config.ts';
import type { CoingeckoSource, Sourced } from '../sources/coingecko/index.ts';
import { isMissing } from '../sources/coingecko/index.ts';
import type { RepeatBuyer } from './repeat.ts';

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
      const { total_tokens, total_realized_pnl_usd } = pnl.data.data.attributes;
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
