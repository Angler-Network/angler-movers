# Backtest: the contract

Tracking issue: #327. This page is the contract between the recorder and dataset (bt-data), the
model (bt-model) and the product (bt-product). Change it in a pull request that says why.

The goal: a note states a direction only when a model is confident. The confidence threshold is
chosen on the train split. Precision and coverage are reported on a later, held-out split, and never
on the train split. This page defines the data. It does not define the model.

## What a row is

One row is one past move of one Solana pool, found the way the detector finds moves, with the
label that the self-grader would give it.

- **Pool and token.** A row describes the pool (`pool`) and its base token (`mint`). The detector
  works per token and reads the top pool. The recorder keeps one pool for each token: the one that
  the lists below rank first.
- **Time of the move (`moveAt`).** The scan that found the move. It is an instant on a 5-minute
  grid. A scan sees only candles that ended at or before `moveAt`, as the live detector does
  (`priceAt` in `grade/grade.ts`).
- **Window (`window`).** `1h`, `6h` or `24h` (`detector.windowsSec`). It is the window with the
  largest change over the threshold at that scan, like `selectMoves`.
- **Threshold.** `MOVE_THRESHOLD_PCT` (15). The change over a window is the price at `moveAt`
  against the price one window earlier, both read with `priceAt` on 5-minute candles.
- **Seen state.** After a move, the same pool and window stay quiet for the length of the window,
  as `detector-seen.json` does (`reportedEntries` and `isSeen` are the live functions).
- **Young pool.** When the pool is younger than the window, the change is the one since its first
  candle (`asOf.sinceOpen = true`), as a note states it.
- **Liquidity floor.** The live detector skips a pool with less than `MOVE_MIN_RESERVE_USD` in
  reserve. CoinGecko has no reserve history, so the recorder cannot apply that floor as of the
  move. It keeps a move only when the pool traded at least `BACKTEST_MIN_VOLUME_24H_USD` (USD) in
  the 24 hours before it. This is a different floor. A consumer that wants the live floor must
  say that it uses a different one.

## The label

The label is what `packages/core/src/grade` says about the hour after the move:

- `startUsd`: price at `moveAt`. `endUsd`: price at `moveAt` + `GRADE_DELAY_SEC` (3600 s).
  Both are the close of the last 5-minute candle that ended at or before that time, if it ended at
  most `GRADE_MAX_CANDLE_AGE_SEC` (900 s) before it. No gap is filled.
- `returnPct = (endUsd / startUsd - 1) * 100`, rounded to 4 decimals.
- `realizedBand`: `flat` below `GRADE_FLAT_PCT` (0.5), `large` from `GRADE_LARGE_PCT` (3), `small`
  between. `realizedDirection`: `flat`, or `up` / `down` by the sign of `returnPct`.
- A move with no usable start or end candle is `ungraded` with the reason (`start_missing`,
  `start_too_old`, `end_missing`, `end_too_old`). These rows stay in the table. The product
  excludes ungraded notes from its hit rate; a consumer that does the same must filter them and say so.
- A move younger than `GRADE_DELAY_SEC + GRADE_SETTLE_SEC` is not in the table.

The settings used are in `manifest.json`. `returnPct` is stored, so a consumer can band it again.

## What the model may use

`asOf` holds only figures computed from candles that ended at or before `moveAt`: price, the change over each
window, the change of the last 5, 15 and 30 minutes, volume over 1, 6 and 24 hours and the 24 hours
before, active candles, volatility, the position in the range of the window, the pool age at the move.

| Field | When it was true | Use for old moves |
| --- | --- | --- |
| `asOf.*` | As of the move | Yes |
| `trades` | As of the move, but only inside the reach of the trades route (see below) | Where present; null elsewhere |
| `today.reserveUsd`, `fdvUsd`, `marketCapUsd` | The day of the recording | No. A drained pool has no reserve today; a pool that grew has more |
| `today.holderCount`, `top10SharePct` | The day of the recording | No, unless the move is within a day or two of the recording |
| `today.mintAuthoritySet`, `freezeAuthoritySet` | The day of the recording | No for a rule that decides on it. An authority can be given up later, and rarely taken back |
| `label.*` | After the move | Never as a feature: it is the target |

The `today` fields are in the table to measure the leakage and to filter rugs after the fact, not
to train on. A model that uses one must say it in the report, and the held-out result must be
shown with and without it. `moveAt` and `id` are not features.

Reserve as of the move does not exist in the data. Volume and active candles stand in for it.

## Trades: missing, not invented

The trades route returns at most 300 recent trades, from the last 24 hours. For a busy pool that
is about a minute. The recorder reads it once per pool that has a move in the last 24 hours. A move
gets `trades` only when at least `GRADE_MIN_TRADES` (10) of those trades are at or before `moveAt`.
The row then holds the flow of the trades from `trades.from` to `moveAt`. This is not the "latest 300
trades" that the live rule reads: the span can be short. A consumer that uses `trades` states the span.
All other rows have `trades: null`. Do not treat null as "no trades".
Expect about 1 in 20 rows or fewer to have trades; see the manifest for the real number.

## The split (by time)

Rows are sorted by `moveAt`. The first `BACKTEST_TRAIN_SHARE` (0.6) of the rows, cut at an instant and
never in the middle of one instant, are `train`. The rest are `test`. Never split at random. The model is fitted,
and its confidence threshold is chosen, on `train` only. Precision and coverage are measured once on `test`.
The page shows the `test` figures and never a train rate.

Leave a gap: drop from `train` every row whose label hour ends after the first `moveAt` of `test`
(`moveAt` + `GRADE_DELAY_SEC` later than `testStart`), so no train label looks at prices of the test period.
Moves on one day are correlated (a market-wide dump moves many pools at once), so say that
the test rows are not independent and give the number of distinct days in `test`.

Coverage is the share of `test` rows (graded) for which the model gives a call. Precision is the
share of those calls whose direction equals `realizedDirection`. `flat` is a possible outcome:
a call "up" on a row that ends flat is a miss, as the grader counts it.

## Bias of the sample (state it where you report)

- The pool lists are read on the day of the recording. A pool that is trending or large today
  survived; one that died is under-represented. Rows of drained pools still exist (a pool that lost
  its reserve after the move is listed while it holds `BACKTEST_UNIVERSE_MIN_RESERVE_USD`), but they are
  fewer than in life.
- The history is the last `BACKTEST_HISTORY_DAYS` days. A market regime of that month is the regime
  of the table.
- The detector sees the markets and trending lists first. The backtest sees every pool in its
  universe. The moves are therefore more than the live agent would have noted.

## Files

| Path | In git | Content |
| --- | --- | --- |
| `backtest/moves.jsonl` | yes | One `BacktestRow` (`packages/core/src/backtest/row-schema.ts`) per line, sorted by `moveAt` |
| `backtest/manifest.json` | yes | `BacktestManifest`: rows, days, calls, the settings used |
| `data/backtest/` | no (`/data/` is ignored) | Raw recordings, compressed (`*.json.gz`): pool lists, merged 5-minute candles of each pool, token info, trades, and the state of the recorder (calls used, pools done) |

The table has no raw responses. Rebuild it from the raw recordings with no CoinGecko call.

## Config

Everything is in `packages/core/src/backtest/config.ts` (`BACKTEST_*` variables, typed, with the
limits). The thresholds, windows, horizon and band edges are the ones of the detector and the grader.
Coefficients and the confidence threshold of the model are `bt-model`'s config; they are not here.
