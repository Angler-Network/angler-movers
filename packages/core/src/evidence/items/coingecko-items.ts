import type { Config } from '../../config/config.ts';
import type { Source } from '../../data-model.ts';
import type { CoingeckoSource } from '../../sources/coingecko/index.ts';
import { iso, MS_PER_SEC, SEC_PER_HOUR, SEC_PER_MIN } from '../../util/time.ts';
import { type EvidenceDraft, entry } from '../collect/draft.ts';
import { sourceOf } from './source.ts';
import { candleSeconds, type MoveWindow, WINDOWS, youngPoolCandles } from './window.ts';

type Response<K extends keyof CoingeckoSource> = Awaited<ReturnType<CoingeckoSource[K]>>;
export type TokenResponse = Response<'token'>;
export type PoolsResponse = Response<'tokenPools'>;
export type OhlcvResponse = Response<'ohlcv'>;
export type TradesResponse = Response<'trades'>;
export type TradesRangeResponse = Response<'tradesRange'>;
export type TopHoldersResponse = Response<'topHolders'>;
export type Pool = PoolsResponse['data']['data'][number];
type Candle = OhlcvResponse['data']['data']['attributes']['ohlcv_list'][number];

/** CoinGecko sends the shares with four decimals; a sum of floats keeps no more than that. */
const PCT_DECIMALS = 4;
const PCT = 100;

/** Labels that later steps (the silent section, the expectation rule) look the items up by. */
export const LIQUIDITY_LABEL = 'Liquidity of the top pool';
export const PRICE_CHANGE_LABEL = 'Price change of the top pool over the window';
export const PRICE_WINDOW_LABEL = 'Window of the price change';
export const POOL_CHOICE_LABEL = 'Top pool';
export const POOL_CREATED_LABEL = 'Creation time of the top pool, which is younger than the window';
export const TOKEN_LABEL = 'Token';
export const POOL_VOLUME_LABEL = 'Trading volume of the top pool over the window';
export const BUY_TRADES_LABEL = 'Buy trades of the top pool in the period read';
export const SELL_TRADES_LABEL = 'Sell trades of the top pool in the period read';
export const TRADES_COUNT_LABEL = 'Number of trades of the top pool in the period read';
export const TRADES_RANGE_LABEL = 'Time range of the trades read';
export const HIGH_LABEL = 'Highest price over the window';
export const LOW_LABEL = 'Lowest price over the window';
export const CANDLES_RANGE_LABEL = 'Time range of the candles behind the highest and lowest price';
export const FIRST_CANDLE_OPEN_LABEL = 'Open of the first candle of the pool';
export const FIRST_CANDLE_START_LABEL = 'Start of the first candle of the pool';
export const FIRST_CANDLE_GAP_LABEL =
  'Time from the creation of the pool to the start of its first candle';
export const CLOSE_LATEST_LABEL = 'Close of the latest candle';
export const CHANGE_SINCE_OPEN_LABEL =
  'Price change of the top pool from the open of its first candle';
const HOLDERS_COUNT_LABEL = 'Number of holders the share covers';
const HOLDERS_SHARE_LABEL = 'Share of the supply held by the largest holders';

/**
 * CoinGecko gives the onchain token its market cap and its fully diluted value. The market cap is
 * the value of the coin on every chain, so for a bridged form of a coin it can sit far above the
 * value of the supply of the Solana mint, and it would sit in a note beside a total supply worth
 * less. Beyond `maxOverFdv` times the fully diluted value the note states the fully diluted value of
 * the Solana mint instead, and its label says so. A small gap is rounding and keeps the market cap.
 */
function capOf(
  { market_cap_usd: marketCap, fdv_usd: fdv }: TokenResponse['data']['data']['attributes'],
  maxOverFdv: number,
): { label: string; value: number | null } {
  if (marketCap !== null && fdv !== null && marketCap > fdv * maxOverFdv) {
    return { label: 'Fully diluted valuation of the Solana mint', value: fdv };
  }
  return marketCap !== null
    ? { label: 'Market cap', value: marketCap }
    : { label: 'Fully diluted valuation', value: fdv };
}

/**
 * The token endpoint sums the trades of its onchain pools on Solana DEXes only. The volume on a coin
 * page also counts centralised exchanges, so it can be many times larger: the label says which one.
 */
export const ONCHAIN_VOLUME_LABEL = 'Solana DEX volume over the last day (onchain pools only)';

export function tokenItems(
  response: TokenResponse,
  at: string,
  maxCapOverFdv: number,
): EvidenceDraft[] {
  const attributes = response.data.data.attributes;
  const source = sourceOf(response, at);
  const cap = capOf(attributes, maxCapOverFdv);
  return [
    ...entry('token', TOKEN_LABEL, attributes.symbol, 'text', source),
    ...entry('price', 'Price', attributes.price_usd, 'usd', source),
    ...entry('volume', ONCHAIN_VOLUME_LABEL, attributes.volume_usd.h24, 'usd', source),
    ...entry('market_cap', cap.label, cap.value, 'usd', source),
  ];
}

/**
 * The pools where the moved token is the base token, the most liquid first. A pool where it is the
 * quote token reports the price, trades and candles of the other token. The id of a base token is
 * `<network>_<mint>`.
 */
export function poolsByLiquidity(pools: readonly Pool[], mint: string): Pool[] {
  return pools
    .filter((pool) => pool.relationships.base_token.data.id.endsWith(`_${mint}`))
    .sort((a, b) => (b.attributes.reserve_in_usd ?? 0) - (a.attributes.reserve_in_usd ?? 0));
}

/** A pool CoinGecko gives no reserve figure for holds no reserve: it is below every floor, zero included. */
export const holdsReserve = (pool: Pool, minReserveUsd: number): boolean => {
  const reserve = pool.attributes.reserve_in_usd;
  return reserve !== null && reserve >= minReserveUsd;
};

/** A pool with reserve and no trade has a price that does not move: its change says nothing about the token. */
export const tradedIn = (pool: Pool, window: MoveWindow): boolean => windowVolume(pool, window) > 0;

const windowVolume = (pool: Pool, window: MoveWindow): number =>
  pool.attributes.volume_usd[WINDOWS[window].poolKey];

/** The limits that make a pool the one a move is about. */
export type PoolFloors = Pick<Config['evidence'], 'poolMinReserveUsd' | 'poolMinVolumeShare'>;

/**
 * The most liquid pools that traded in the window. When no pool traded, the most liquid pools, as
 * there is nothing better to read. A pool with less than `minReserveUsd` in reserve is not a
 * candidate: its price moves on a few dollars.
 */
export function topPools(
  pools: readonly Pool[],
  mint: string,
  limit: number,
  window: MoveWindow = '24h',
  minReserveUsd = 0,
): Pool[] {
  const own = poolsByLiquidity(pools, mint).filter((pool) => holdsReserve(pool, minReserveUsd));
  const traded = own.filter((pool) => tradedIn(pool, window));
  return (traded.length > 0 ? traded : own).slice(0, limit);
}

/**
 * The pool a move is about: the most liquid pool above the reserve floor that traded in the window
 * and holds at least `poolMinVolumeShare` of the volume of the busiest one. The most liquid pool can
 * hold a few dollars of trades while another pool carries the market; its change, high and low then
 * come from a handful of trades. When no pool traded, the most liquid one.
 */
export function topPool(
  pools: readonly Pool[],
  mint: string,
  window: MoveWindow,
  floors: PoolFloors,
): Pool | undefined {
  const candidates = topPools(pools, mint, Infinity, window, floors.poolMinReserveUsd);
  const busiest = Math.max(...candidates.map((pool) => windowVolume(pool, window)));
  return candidates.find(
    (pool) => windowVolume(pool, window) >= busiest * floors.poolMinVolumeShare,
  );
}

/** The creation time of a pool that is younger than the window: its data starts there, not at the window start. */
export function youngPoolCreatedAt(pool: Pool, window: MoveWindow, at: string): string | undefined {
  const { pool_created_at: created } = pool.attributes;
  if (created === null) return undefined;
  const windowStart = Date.parse(at) - WINDOWS[window].hours * SEC_PER_HOUR * MS_PER_SEC;
  return Date.parse(created) > windowStart ? created : undefined;
}

/**
 * The pool items and the candle items of one pool. The change computed from the candles of a young
 * pool stands for the one CoinGecko reports for the window, so the evidence holds one change.
 */
export function poolWithCandles(
  poolDrafts: readonly EvidenceDraft[],
  candleDrafts: readonly EvidenceDraft[],
): EvidenceDraft[] {
  const computed = candleDrafts.some((draft) => draft.label === CHANGE_SINCE_OPEN_LABEL);
  return [
    ...poolDrafts.filter((draft) => !(computed && draft.label === PRICE_CHANGE_LABEL)),
    ...candleDrafts,
  ];
}

/** A more liquid pool of the same token traded in the window, and was left out for its small share of the volume. */
const passedOver = (pool: Pool, response: PoolsResponse, window: MoveWindow): boolean =>
  response.data.data.some(
    (other) =>
      other.relationships.base_token.data.id === pool.relationships.base_token.data.id &&
      (other.attributes.reserve_in_usd ?? 0) > (pool.attributes.reserve_in_usd ?? 0) &&
      tradedIn(other, window),
  );

/** `poolPage` is the page of this pool: the figures are the pool's, not the token's. */
export function poolItems(
  pool: Pool,
  response: PoolsResponse,
  poolPage: string,
  window: MoveWindow,
  at: string,
): EvidenceDraft[] {
  const { price_change_percentage, reserve_in_usd, volume_usd, name } = pool.attributes;
  const source = sourceOf(response, at, poolPage);
  const createdAt = youngPoolCreatedAt(pool, window, at);
  const choice = tradedIn(pool, window)
    ? `${name}, the most liquid pool that traded${passedOver(pool, response, window) ? ' (more liquid pools with far less volume were skipped)' : ''}`
    : `${name}, the most liquid pool (no pool of the token traded in the window)`;
  const change = entry(
    'price_change',
    PRICE_CHANGE_LABEL,
    price_change_percentage[WINDOWS[window].poolKey],
    'pct',
    source,
  );
  return [
    ...change,
    ...(change.length > 0
      ? entry('window', PRICE_WINDOW_LABEL, WINDOWS[window].text, 'text', source)
      : []),
    ...entry('liquidity', LIQUIDITY_LABEL, reserve_in_usd, 'usd', source),
    ...entry('volume', POOL_VOLUME_LABEL, volume_usd[WINDOWS[window].poolKey], 'usd', source),
    ...entry('pool', POOL_CHOICE_LABEL, choice, 'text', source),
    ...(createdAt ? entry('pool', POOL_CREATED_LABEL, createdAt, 'time', source) : []),
  ];
}

/**
 * High and low of the candles of the window, and the time range those candles cover. The window ends
 * at the newest candle and starts one window before it. The candle that holds that start is kept:
 * the change CoinGecko reports is measured from the price at that instant, so a range that left the
 * candle out could be narrower than the change. A pool that traded for less than the window gives the
 * candles it has; empty intervals have no candle, so counting candles would reach back past the window.
 * The range ends at the end of the newest candle, or at `at` when that candle is not over yet.
 * A pool younger than the window gives its candles from its creation on. The candle that holds the
 * creation is kept: with minute candles its open is the first trade of the pool, and leaving it out
 * would start the change after the price had already moved, which can flip its sign. The change of
 * such a pool is computed from the open of its first candle to the close of the newest candle,
 * because CoinGecko's figure for the window starts at an instant the note cannot show. The low and
 * the high are of the same candles, so the range and the change agree.
 */
export function ohlcvItems(
  response: OhlcvResponse,
  window: MoveWindow,
  at: string,
  poolCreatedAt?: string,
): EvidenceDraft[] {
  const all = response.data.data.attributes.ohlcv_list;
  if (all.length === 0) return [];
  const { hours, candles } = WINDOWS[window];
  const spec = poolCreatedAt ? youngPoolCandles(poolCreatedAt, at) : candles;
  const newest = Math.max(...all.map(([time]) => time));
  const inWindow = all.filter(([time]) => time >= newest - hours * SEC_PER_HOUR);
  const created = poolCreatedAt ? Date.parse(poolCreatedAt) / MS_PER_SEC : undefined;
  const candleLength = candleSeconds(spec.timeframe, spec.aggregate);
  const sinceCreation = inWindow.filter(
    ([time]) => created === undefined || time + candleLength > created,
  );
  const kept = sinceCreation.length > 0 ? sinceCreation : inWindow;
  const first = Math.min(...kept.map(([time]) => time));
  const candleEnd = newest + candleLength;
  const rangeEnd = Math.max(newest, Math.min(candleEnd, Date.parse(at) / MS_PER_SEC));
  const source = sourceOf(response, at);
  const high = Math.max(...kept.map(([, , candleHigh]) => candleHigh));
  const low = Math.min(...kept.map(([, , , candleLow]) => candleLow));
  return [
    ...entry('ohlcv', HIGH_LABEL, high, 'usd', source),
    ...entry('ohlcv', LOW_LABEL, low, 'usd', source),
    ...entry(
      'window',
      CANDLES_RANGE_LABEL,
      `${iso(first * MS_PER_SEC)} to ${iso(rangeEnd * MS_PER_SEC)}`,
      'period',
      source,
    ),
    ...(sinceCreation.length > 0 && created !== undefined
      ? sinceOpenItems(sinceCreation, created, source)
      : []),
  ];
}

/**
 * Open of the oldest candle, close of the newest, and the change between them; none when the open is
 * not a price. A pool with no trade in the minute of its creation has a first candle that starts
 * later: that start and how long after the creation it is are stored too, so a note can name them.
 */
function sinceOpenItems(
  candles: readonly Candle[],
  createdSec: number,
  source: Source,
): EvidenceDraft[] {
  const oldest = candles.reduce((a, b) => (b[0] < a[0] ? b : a));
  const newest = candles.reduce((a, b) => (b[0] > a[0] ? b : a));
  const open = oldest[1];
  const close = newest[4];
  if (open <= 0) return [];
  const startsAfterCreation = oldest[0] > createdSec;
  return [
    ...entry('ohlcv', FIRST_CANDLE_OPEN_LABEL, open, 'usd', source),
    ...(startsAfterCreation
      ? [
          ...entry('window', FIRST_CANDLE_START_LABEL, iso(oldest[0] * MS_PER_SEC), 'time', source),
          ...entry(
            'window',
            FIRST_CANDLE_GAP_LABEL,
            gapText(oldest[0] - createdSec),
            'text',
            source,
          ),
        ]
      : []),
    ...entry('ohlcv', CLOSE_LATEST_LABEL, close, 'usd', source),
    ...entry(
      'price_change',
      CHANGE_SINCE_OPEN_LABEL,
      Number((((close - open) / open) * PCT).toFixed(PCT_DECIMALS)),
      'pct',
      source,
    ),
  ];
}

const gapText = (seconds: number): string => {
  const minutes = Math.round(seconds / SEC_PER_MIN);
  return minutes < 1 ? 'less than 1 min' : `${minutes} min`;
};

/**
 * The buy and sell counts of the trades of the move window that the range route returned, the number
 * of trades and the range they cover, first to last trade. A pool with more trades than the page
 * limit reads gives only the newest ones, so a count says nothing without how far back it reaches.
 */
export function tradeItems(response: TradesRangeResponse, at: string): EvidenceDraft[] {
  const trades = response.data.data;
  if (trades.length === 0) return [];
  const source = sourceOf(response, at);
  const buys = trades.filter((trade) => trade.attributes.kind === 'buy').length;
  const times = trades.map((trade) => Date.parse(trade.attributes.block_timestamp));
  const range = `${iso(Math.min(...times))} to ${iso(Math.max(...times))}`;
  return [
    ...entry('trades', BUY_TRADES_LABEL, buys, 'count', source),
    ...entry('trades', SELL_TRADES_LABEL, trades.length - buys, 'count', source),
    ...entry('trades', TRADES_COUNT_LABEL, trades.length, 'count', source),
    ...entry('window', TRADES_RANGE_LABEL, range, 'period', source),
  ];
}

/**
 * The share CoinGecko lists for each holder, added up, and how many holders it covers: the route can
 * return fewer than asked. A token with no listed holder gives no item.
 */
export function topHolderItems(response: TopHoldersResponse, at: string): EvidenceDraft[] {
  const held = holderShare(response);
  if (!held) return [];
  const source = sourceOf(response, at);
  return [
    ...entry('holders', HOLDERS_COUNT_LABEL, held.count, 'count', source),
    ...entry('holders', HOLDERS_SHARE_LABEL, held.sharePct, 'pct', source),
  ];
}

/** The holders the list has and the share of the supply they own together; none for an empty list. */
export function holderShare(
  response: TopHoldersResponse,
): { count: number; sharePct: number } | undefined {
  const { holders } = response.data.data.attributes;
  if (holders.length === 0) return undefined;
  const share = holders.reduce((sum, holder) => sum + holder.percentage, 0);
  return { count: holders.length, sharePct: Number(share.toFixed(PCT_DECIMALS)) };
}
