import { z } from 'zod';
import { csvList } from '../config/env-schema.ts';
import { base58Address } from '../util/address.ts';

/** Env variables of the "Who knew?" note: what is read after a news item, and when. */
export const whoKnewEnvShape = {
  // The analysis waits this long after the publication, so the price after it has candles.
  WHOKNEW_ANALYSIS_DELAY_SEC: z.coerce.number().int().min(0).max(3_600).default(600),
  // The price after the publication is measured over this long from it. A note written before it has
  // passed says so, and the watcher reads the candles again once it has.
  WHOKNEW_AFTER_HORIZON_SEC: z.coerce.number().int().min(60).max(21_600).default(3_600),
  // The read of the price after the horizon is tried this many times, this many seconds apart; a
  // read that fails every time leaves the stored note as it is.
  WHOKNEW_REFRESH_TRIES: z.coerce.number().int().min(1).max(10).default(3),
  WHOKNEW_REFRESH_RETRY_SEC: z.coerce.number().int().min(30).max(3_600).default(300),
  // Each analysis costs CoinGecko calls; past this many in an hour, an event gets no note.
  WHOKNEW_MAX_PER_HOUR: z.coerce.number().int().min(1).max(600).default(30),
  // A wallet that bought less than this in the window is not listed as a buyer before publication.
  WHOKNEW_MIN_BUY_USD: z.coerce.number().positive().default(100),
  // The verdict of a note calls the flow before the news unusual buying (or selling) when buys (or
  // sells) are at least this many times the other side and are at least the second value in USD.
  WHOKNEW_UNUSUAL_RATIO: z.coerce.number().min(1).default(3),
  WHOKNEW_UNUSUAL_MIN_USD: z.coerce.number().positive().default(1_000),
  // The floor of a listed buyer also grows with the pool: at least this share of the buys of the period.
  WHOKNEW_MIN_BUY_SHARE: z.coerce.number().min(0).max(1).default(0.02),
  // A signer reads as an automated wallet, and is listed last, when its own trades in the window show
  // this many trades a minute, or this many buys and this many sells, or this many buys of one amount.
  WHOKNEW_BOT_TRADES_PER_MIN: z.coerce.number().positive().default(10),
  WHOKNEW_BOT_SIDE_TRADES: z.coerce.number().int().min(1).default(3),
  WHOKNEW_BOT_EQUAL_AMOUNTS: z.coerce.number().int().min(2).default(5),
  // The score of an event: its flow before the news (how many times the period before it was traded,
  // weighed by how one-sided the trading was) plus this many points for each percent of price change
  // after it. A price change of at least WHOKNEW_PRICE_MOVE_PCT percent is a price move. The home
  // page leads with the highest score, among the events flagged unusual, of the last WHOKNEW_LEAD_HOURS hours.
  WHOKNEW_SCORE_PRICE_WEIGHT: z.coerce.number().min(0).default(0.5),
  WHOKNEW_PRICE_MOVE_PCT: z.coerce.number().positive().default(3),
  WHOKNEW_LEAD_HOURS: z.coerce.number().int().min(1).max(720).default(72),
  // `movers whoknew backfill` reads the news of this many days, and stops once it has made this many
  // CoinGecko calls (a rerun goes on where it stopped).
  WHOKNEW_BACKFILL_DAYS: z.coerce.number().int().min(1).max(30).default(30),
  WHOKNEW_BACKFILL_RECENT_HOURS: z.coerce.number().int().min(1).max(720).default(48),
  WHOKNEW_BACKFILL_MAX_CALLS: z.coerce.number().int().min(1).default(3_000),
  // The watcher runs that backfill once on start, in live mode, so a new data folder or a new note format fills without a command.
  WHOKNEW_BACKFILL_ON_START: z.stringbool().default(true),
  // Each listed buyer costs one Solana RPC call, to read who received the token. Past this many in a note, a buyer is listed as a signer.
  WHOKNEW_RECEIVER_MAX_CALLS: z.coerce.number().int().min(0).max(100).default(10),
  // A note keeps the trades its figures add up, for the sheet that opens on a figure. A pool with more keeps the largest this many and says so.
  WHOKNEW_STORED_TRADES_MAX: z.coerce.number().int().min(1).max(5_000).default(500),
  // The repeat early buyers views list the windows of this many notes, newest first.
  WHOKNEW_REPEAT_MAX_WINDOWS: z.coerce.number().int().min(1).max(500).default(20),
  // The repeat early buyers page adds a CoinGecko line to each wallet: its realized profit and loss, and whether it is a top trader of the token.
  // One page makes this many CoinGecko calls at most (a wallet is one call, a token one more); a line is kept this long before it is read again.
  WHOKNEW_WALLET_LINES_MAX_CALLS: z.coerce.number().int().min(0).max(200).default(30),
  WHOKNEW_WALLET_LINE_TTL_SEC: z.coerce.number().int().min(60).default(3_600),
  // A token page with no note reads CoinGecko and the Angler feed for the mint: the answer is kept this long for each mint,
  // and all mints together make this many reads an hour. Past it the page says the token was not read yet.
  WHOKNEW_TOKEN_ANSWER_TTL_SEC: z.coerce.number().int().min(60).default(900),
  WHOKNEW_TOKEN_READS_PER_HOUR: z.coerce.number().int().min(0).max(1_000).default(30),
  // The line says when most of a wallet's realized profit is stablecoin (these mints, USDC and USDT), the flow of a router or a market maker, and when it is over this many times what the wallet bought in the events.
  WHOKNEW_STABLE_MINTS: csvList(
    'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v,Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
  ).pipe(z.array(base58Address)),
  WHOKNEW_STABLE_SHARE: z.coerce.number().min(0).max(1).default(0.5),
  WHOKNEW_PNL_OUTSIZED_RATIO: z.coerce.number().positive().default(1_000),
  // The track record of a wallet before news (price after, in the direction of its net buy): the rate is shown from this many notes.
  WHOKNEW_TRACK_MIN_RATE_NOTES: z.coerce.number().int().min(1).default(3),
  // The track record list holds the wallets that were a top buyer before at least this many notes with a price after.
  WHOKNEW_TRACK_MIN_NOTES: z.coerce.number().int().min(1).default(2),
  // A wallet reads as a likely market maker or bot when the number of its tokens, or the share it sold of what it bought, is above this
  // quantile (0 to 1) of the same figure over all wallets of the notes read. The cut is computed from the notes, never listed by hand.
  WHOKNEW_TRACK_MAKER_QUANTILE: z.coerce.number().gt(0).lt(1).default(0.9),
};

const whoKnewEnvSchema = z.object(whoKnewEnvShape);

/** The buffer must hold the window and the baseline before it, and the wait until the note is written and until its price after is read again. */
export const spanHoldsBaselineAndDelay = (env: {
  PRENEWS_BUFFER_SPAN_SEC: number;
  PRENEWS_WINDOW_SEC: number;
  WHOKNEW_ANALYSIS_DELAY_SEC: number;
  WHOKNEW_AFTER_HORIZON_SEC: number;
}) =>
  env.PRENEWS_BUFFER_SPAN_SEC >=
  2 * env.PRENEWS_WINDOW_SEC +
    Math.max(env.WHOKNEW_ANALYSIS_DELAY_SEC, env.WHOKNEW_AFTER_HORIZON_SEC);

export function buildWhoKnewConfig(env: z.infer<typeof whoKnewEnvSchema>) {
  return {
    analysisDelaySec: env.WHOKNEW_ANALYSIS_DELAY_SEC,
    afterHorizonSec: env.WHOKNEW_AFTER_HORIZON_SEC,
    ohlcvTimeframe: 'minute',
    ohlcvAggregate: 1,
    /** The most candles one OHLCV call returns. */
    ohlcvMaxCandles: 1_000,
    /** The flow chart of a note starts this long before the publication. It ends at the price-after horizon. */
    chartLeadSec: 1_800,
    refreshTries: env.WHOKNEW_REFRESH_TRIES,
    refreshRetrySec: env.WHOKNEW_REFRESH_RETRY_SEC,
    maxPerHour: env.WHOKNEW_MAX_PER_HOUR,
    minBuyUsd: env.WHOKNEW_MIN_BUY_USD,
    minBuyShare: env.WHOKNEW_MIN_BUY_SHARE,
    bot: {
      perMinute: env.WHOKNEW_BOT_TRADES_PER_MIN,
      sideTrades: env.WHOKNEW_BOT_SIDE_TRADES,
      equalAmounts: env.WHOKNEW_BOT_EQUAL_AMOUNTS,
    },
    unusualRatio: env.WHOKNEW_UNUSUAL_RATIO,
    unusualMinUsd: env.WHOKNEW_UNUSUAL_MIN_USD,
    priceWeight: env.WHOKNEW_SCORE_PRICE_WEIGHT,
    priceMovePct: env.WHOKNEW_PRICE_MOVE_PCT,
    leadHours: env.WHOKNEW_LEAD_HOURS,
    backfillDays: env.WHOKNEW_BACKFILL_DAYS,
    backfillRecentHours: env.WHOKNEW_BACKFILL_RECENT_HOURS,
    backfillFile: 'whoknew-backfill.json',
    /** The news of a coin is read in slices of this many days: one read returns the newest items only, so a long window would reach no further back than its newest items. */
    backfillSliceDays: 3,
    backfillMaxCalls: env.WHOKNEW_BACKFILL_MAX_CALLS,
    backfillOnStart: env.WHOKNEW_BACKFILL_ON_START,
    receiverMaxCalls: env.WHOKNEW_RECEIVER_MAX_CALLS,
    storedTradesMax: env.WHOKNEW_STORED_TRADES_MAX,
    repeatMaxWindows: env.WHOKNEW_REPEAT_MAX_WINDOWS,
    walletLinesMaxCalls: env.WHOKNEW_WALLET_LINES_MAX_CALLS,
    walletLineTtlSec: env.WHOKNEW_WALLET_LINE_TTL_SEC,
    stableMints: env.WHOKNEW_STABLE_MINTS,
    stableShare: env.WHOKNEW_STABLE_SHARE,
    pnlOutsizedRatio: env.WHOKNEW_PNL_OUTSIZED_RATIO,
    trackMinRateNotes: env.WHOKNEW_TRACK_MIN_RATE_NOTES,
    trackMinNotes: env.WHOKNEW_TRACK_MIN_NOTES,
    trackMakerQuantile: env.WHOKNEW_TRACK_MAKER_QUANTILE,
    walletLinesFile: 'whoknew-wallet-lines.json',
    tokenAnswerTtlSec: env.WHOKNEW_TOKEN_ANSWER_TTL_SEC,
    tokenReadsPerHour: env.WHOKNEW_TOKEN_READS_PER_HOUR,
    tokenAnswersFile: 'whoknew-token-answers.json',
    storeSubdir: 'whoknew',
    pendingFile: 'whoknew-pending.json',
  } as const;
}
