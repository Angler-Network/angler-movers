import type { CoingeckoSource, OhlcvOptions, TrendingDuration } from './types.ts';

/**
 * One response ready to write as JSON. It is the parsed response, not the raw text: the schemas
 * turn numeric strings into numbers and drop the keys they do not list, so a fixture holds only
 * what the agent reads. The values are those the real API returned.
 */
export interface RecordedFile {
  /** Relative to the CoinGecko fixtures directory. */
  path: string;
  json: unknown;
}

export interface RecordTokenOptions {
  ohlcv: OhlcvOptions;
  /** Pools kept per token, best first. */
  maxPools: number;
  /** Latest trades kept for the token's main pool. */
  maxTrades: number;
  /**
   * Also record the trades above this value in USD, whole: a cut page would read as a complete one,
   * because a page under the 300-trade cap is taken to reach back a day.
   */
  largeTradeUsd: number;
}

/** The responses that are not tied to one token, including the stablecoin list. Call this on a live source. */
export async function recordMarketData(
  source: CoingeckoSource,
  trendingDuration: TrendingDuration,
): Promise<RecordedFile[]> {
  const responses = await Promise.all([
    source.categoryMarkets(),
    source.stablecoins(),
    source.categories(),
    source.trendingPools(trendingDuration),
  ]);
  return responses.map((r) => ({ path: r.fixture, json: r.data }));
}

/**
 * Every response the agent reads for one token: token, info, pools, candles and trades of its
 * main pool, the symbol search that resolves it, and the coin page when CoinGecko lists one. Call this on a live source, then write
 * each file under `<fixtures>/coingecko/<path>`.
 */
export async function recordToken(
  source: CoingeckoSource,
  mint: string,
  options: RecordTokenOptions,
): Promise<RecordedFile[]> {
  const [token, info, pools] = await Promise.all([
    source.token(mint),
    source.tokenInfo(mint),
    source.tokenPools(mint),
  ]);
  const search = await source.search(token.data.data.attributes.symbol);
  const keptPools = { data: pools.data.data.slice(0, options.maxPools) };
  const mainPool = keptPools.data[0]?.attributes.address;
  const files: RecordedFile[] = [
    { path: token.fixture, json: token.data },
    { path: search.fixture, json: search.data },
    { path: info.fixture, json: info.data },
    { path: pools.fixture, json: keptPools },
  ];
  if (mainPool) {
    const [ohlcv, trades, large] = await Promise.all([
      source.ohlcv(mainPool, options.ohlcv),
      source.trades(mainPool),
      source.largeTrades(mainPool, options.largeTradeUsd),
    ]);
    files.push(
      { path: ohlcv.fixture, json: ohlcv.data },
      { path: trades.fixture, json: { data: trades.data.data.slice(0, options.maxTrades) } },
      { path: large.fixture, json: large.data },
    );
  }
  const coinId = info.data.data.attributes.coingecko_coin_id;
  if (coinId) {
    const coin = await source.coin(coinId);
    files.push({ path: coin.fixture, json: coin.data });
    // A plan without the route answers with an error: the token then has no insight item in demo mode.
    const insights = await source.insights(coinId).catch(() => undefined);
    if (insights) files.push({ path: insights.fixture, json: insights.data });
  }
  return files;
}

/**
 * The top-holders response of one token, and the holder addresses, whose accounts the recorder reads
 * next. It is a separate call from `recordToken` because the route needs a paid plan: a recorder on a
 * lower plan skips it and the token has no holder item in demo mode.
 */
export async function recordTopHolders(
  source: CoingeckoSource,
  mint: string,
): Promise<{ files: RecordedFile[]; addresses: string[] }> {
  const holders = await source.topHolders(mint);
  return {
    files: [{ path: holders.fixture, json: holders.data }],
    addresses: holders.data.data.attributes.holders.map((holder) => holder.address),
  };
}
