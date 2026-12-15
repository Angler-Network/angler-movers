# Backtest: the contract

This page is the contract between the recorder and its dataset, the model and the product. Change
it in a pull request that says why.

The goal: every graded note carries three calls (size, risk, direction), each graded on its own
against its own baseline. A direction is stated only when the direction call is strong. For every
call the page shows the held-out hit rate beside its baselines and its held-out sample size, and
never a train-split rate. This page defines the data and the labels. It does not define the models.

## What a row is

One row is one past move of one Solana pool, found the way the detector finds moves, with the
label that the self-grader would give it.

- **Pool and token.** A row describes the pool (`pool`) and its base token (`mint`). The detector
  works per token and reads the top pool. The recorder keeps one pool for each token: the one that
  the lists below rank first.
- **Time of the move (`moveAt`).** The scan that found the move. It is an instant on a 5-minute
  grid. A scan sees only candles that ended at or before `moveAt`, as the live detector does
  (`priceAt` in `grade/grading/grade.ts`).
- **Window (`window`).** `1h`, `6h` or `24h` (`detector.windowsSec`). It is the window with the
  largest change over the threshold at that scan, like `selectMoves`.
- **Threshold.** `MOVE_THRESHOLD_PCT` (15). The change over a window is the price at `moveAt`
  against the price one window earlier, both read with `priceAt` on 5-minute candles.
- **Seen state.** After a move, the same pool and window stay quiet for the length of the window,
  as `detector-seen.json` does (`reportedEntries` and `isSeen` are the live functions).
- **Young pool.** When the pool is younger than the window, the change is the one since its first
  candle (`asOf.sinceOpen = true`), as a note states it.
- **Cap for each pool.** A pool keeps at most `BACKTEST_MAX_MOVES_PER_POOL` (8) of its moves, evenly
  spaced in time (`spreadMoves`, always the first and the last). Without it a few volatile pools make most
  of the table: the first full run found 30,198 moves in 709 pools, 43 for each pool. The manifest holds
  `movesFound` (before the cap) and `rows` (after). The raw recordings hold every candle, so another cap is a
  rebuild with no call.
- **Cap for each day.** A UTC day keeps at most `BACKTEST_MAX_MOVES_PER_DAY` (150) rows, evenly spaced. The pool
  lists are read on the day of the recording and are mostly young pools, so the last days hold most of the moves
  (the first build held 38% of its rows on the last two days, which would make the held-out split three days).
  The cap makes the quiet and the busy days weigh nearly the same. It is a sampling choice: the table is not the
  live rate of moves, and a consumer must not read the number of rows of a day as the activity of that day.
- **Liquidity floor.** The live detector skips a pool with less than `MOVE_MIN_RESERVE_USD` in
  reserve. CoinGecko has no reserve history, so the recorder cannot apply that floor as of the
  move. It keeps a move only when the pool traded at least `BACKTEST_MIN_VOLUME_24H_USD` (USD) in
  the 24 hours before it. This is a different floor. A consumer that wants the live floor must
  say that it uses a different one.

## The labels: three calls

Every graded note carries three calls, each graded on its own against its own baseline. The table
holds the continuous outcome of the hour after the move; each call's class is derived from it with
the edges in config, so a consumer never re-records to change an edge.

The outcome (`label`) is what `packages/core/src/grade` says about the hour after the move:

- `startUsd`: price at `moveAt`. `endUsd`: price at `moveAt` + `GRADE_DELAY_SEC` (3600 s).
  Both are the close of the last 5-minute candle that ended at or before that time, if it ended at
  most `GRADE_MAX_CANDLE_AGE_SEC` (900 s) before it. No gap is filled.
- `returnPct = (endUsd / startUsd - 1) * 100`, rounded to 4 decimals.
- `maxDropPct` and `maxRisePct`: the lowest low and the highest high of the 5-minute candles that
  opened in that hour, against `startUsd`. Null when no candle opened (no trade in the hour).
- A move with no usable start or end candle is `ungraded` with the reason (`start_missing`,
  `start_too_old`, `end_missing`, `end_too_old`). These rows stay in the table. The product
  excludes ungraded notes from its hit rate; a consumer that does the same must filter them and say so.
- A move younger than `GRADE_DELAY_SEC + GRADE_SETTLE_SEC` is not in the table.

The three calls and their classes, from a graded row:

| Call | Class | Rule |
| --- | --- | --- |
| Size | `flat`, `small`, `large` | `abs(returnPct)` under `BACKTEST_SIZE_FLAT_PCT`, from `BACKTEST_SIZE_LARGE_PCT`, or between (same rule as `bandOf`) |
| Risk | `crash`, `no_crash` | `crash` when `maxDropPct` is at or under `-BACKTEST_CRASH_PCT`. A graded row with null `maxDropPct` is `no_crash` |
| Direction (`continuation` in `results.json`) | `continued`, `reversed`, `flat` | The sign of `returnPct` against `moveDirection`; `flat` when the size class is `flat` |

A direction is stated only when the direction call is strong: it is a call between `continued`
and `reversed`, and it is stated only above the confidence threshold chosen on `train`. Below it the
note says "direction unclear". The size and risk calls always stand.

**Edges are chosen on the train rows.** `BACKTEST_SIZE_FLAT_PCT`, `BACKTEST_SIZE_LARGE_PCT` and
`BACKTEST_CRASH_PCT` are set from the `train` split of the table (the quantiles of `abs(returnPct)`
and of `maxDropPct` of the train rows, so that each class has enough rows), then fixed in config.
The test split is never read to choose them. `manifest.json` records the edges and the number of
train rows they came from (`edges`). The values now in config come from the table recorded on 9 December 2026
(1,920 train rows, 1,722 of them graded, train until 1 December 10:45 UTC): flat below 2.87 %, large from 10 %, crash at a drop of
28.79 % or more (the 33rd and 67th percentile of the size of the next hour, and the drop that 10 % of the train rows
exceed). They are far wider than the grader's 0.5 % and 3 %: the pools of this table are young and volatile. They
are the edges the live notes use now: the product reads the same `BACKTEST_*` variables, stores them with each
call and grade, refuses to score when they differ from the `edges` of `results.json`, and says on the page which
edges it uses.

The baselines of a call are on the held-out split, and there are three: the share of the class most frequent
in `train` (always-majority of train), the share of the class most frequent in `test` (always-majority of
test), and a coin flip (1 over the number of classes that the call chooses between). The gain is the rate minus
the highest of the three, which the product shows. Each call's held-out sample size is its count of graded
`test` rows.

## What the model may use

`asOf` holds only figures computed from candles that ended at or before `moveAt`: price, the change over each
window, the change of the last 5, 15 and 30 minutes, volume over 1, 6 and 24 hours and the 24 hours
before, active candles, volatility, the position in the range of the window, the pool age at the move.
The volatility is the standard deviation of the returns between consecutive 5-minute closes, and a slot with no
candle carries the last price, so it counts as a return of zero. A note's label for the figure says so; it is not
the deviation of the returns between the candles that exist.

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

What this means for the risk call: liquidity removed is not recorded (no reserve history), and exact-split
bot trades exist only in `trades`, which is null for most rows. Holder concentration and the authorities
are `today` figures. A risk model built on the table can therefore use pool age, volume collapse,
volatility and the position in the range as of the move; any sign that comes from `today` or `trades`
must be reported with its leakage or its coverage limit.

## Trades: missing, not invented

The recorder reads the `/trades` route, which returns at most 300 recent trades, from the last 24 hours.
For a busy pool that is about a minute. (The `trades/range` route, which the Who knew notes read, has no such
limit; the recorder does not use it yet.) The recorder reads it once per pool that has a move in the last 24 hours. A move
gets `trades` only when at least `BACKTEST_MIN_TRADES` (10) of those trades are at or before `moveAt`.
The row then holds the flow of the trades from `trades.from` to `moveAt`. This is not the "latest 300
trades" that the live rule reads: the span can be short. A consumer that uses `trades` states the span.
All other rows have `trades: null`. Do not treat null as "no trades".
Expect about 1 in 20 rows or fewer to have trades; see the manifest for the real number.

## The split (by time)

Rows are sorted by `moveAt`. The first `BACKTEST_TRAIN_SHARE` (0.6) of the rows, cut at an instant and
never in the middle of one instant, are `train`. The rest are `test`. Never split at random. The model is fitted,
and its confidence threshold is chosen, on `train` only. Precision and coverage are measured once on `test`.
The page shows the `test` figures and never a train rate.

The split is the function `splitByTime` in `packages/core/src/backtest/table/split.ts`. Use it, do not write a second one.
It leaves a gap: it drops from `train` every row whose label hour ends after the first `moveAt` of `test`
(`moveAt` + `GRADE_DELAY_SEC` later than `testStart`), so no train label looks at prices of the test period.
Moves on one day are correlated (a market-wide dump moves many pools at once), so say that
the test rows are not independent and give the number of distinct days in `test`.

For the size and risk calls, the model always answers: the rate is its hit rate on all graded `test`
rows. For the direction, coverage is the share of graded `test` rows where the model states a direction
(the confidence is over the threshold), and precision is the share of those whose class equals the
stated one. A row that ends `flat` is a miss for a stated direction, as the grader counts it.

## Bias of the sample (state it where you report)

- The pool lists are read on the day of the recording. A pool that is trending or large today
  survived; one that died is under-represented. Rows of drained pools still exist (a pool that lost
  its reserve after the move is listed while it holds `BACKTEST_UNIVERSE_MIN_RESERVE_USD`), but they are
  fewer than in life.
- The history is the last `BACKTEST_HISTORY_DAYS` days. A market regime of that month is the regime
  of the table.
- The detector sees the markets and trending lists first. The backtest sees every pool in its
  universe. The moves are therefore more than the live agent would have noted.

## How the recorder works

`npm run backtest -- record` reads CoinGecko (Pro key in `COINGECKO_API_KEY`), `-- build` turns the
recordings into the table with no call, `-- edges` prints the size edges and the crash size that the train
rows suggest. The recorder is resumable (each file on disk is skipped), paced under `BACKTEST_REQUESTS_PER_MIN`
and counts every call (retries too) in `data/backtest/state.json`; it stops before `BACKTEST_MAX_CALLS`.

1. The universe: trending pools, top pools by 24 hour volume, new pools, and one megafilter list for each
   age band of `BACKTEST_AGE_BANDS_HOURS`, many pages each, one pool for each token, the lists taking turns.
2. The 5-minute candles of each pool, newest first with `before_timestamp`, back to
   `BACKTEST_HISTORY_DAYS` plus one day, or to the first trade of the pool.
3. A replay of the scans over those candles (`replay.ts`): every 5 minutes, the live `selectMoves` and seen-state.
4. The token info (holders, top-10 share, authorities) of each token with a move, and the trades of each pool
   with a move in the last 24 hours.

The change over a window is computed from candle closes, not read from the CoinGecko field. They agree to
within the movement between two reads, and differ when a pool has a one-candle spike in its history.

## Live features

A live note computes the `asOf` and `trades` fields of a move with `liveFeatures`
(`packages/core/src/backtest/table/live.ts`): one call of the 5-minute candles of the pool (the last two days) and one of
its recent trades, at the moment of the note. It and the recorder both call `featuresAt`, so a model trained on the
table scores live moves with the same figures. A test fixes this: the same candles give the same features through
both. The `today` fields are not computed live; a model must not use them (see above). The trades are null when
the route cannot be read, or holds fewer than `BACKTEST_MIN_TRADES` trades before the note, as in the table.

## What a note says of the result

The calls section of a note ends with two lines built from `results.json` (`packages/core/src/grade/calls/call-record.ts`).
The first gives the held-out hit rate of the size and risk calls, each beside the better of its baselines (the
stricter majority and the coin flip), and the number of held-out moves. A direction call that has a rate is given
the same way; one that was never stated says how many held-out moves it was stated on (none now). The second names
the period of past moves the model was fitted on, that it knows one market regime, the period of pool candles the
call reads, and that it is not advice. Every figure is a stored item (kind `track_record`, source "Track record"),
so the grounding check holds for them like any other figure.

## Files

| Path | In git | Content |
| --- | --- | --- |
| `backtest/moves.jsonl` | yes | One `BacktestRow` (`packages/core/src/backtest/table/row-schema.ts`) per line, sorted by `moveAt` |
| `backtest/manifest.json` | yes | `BacktestManifest`: rows, days, calls, the settings used |
| `backtest/model.json` | yes | The coefficients of the three calls, the filter cuts and the direction threshold (`modelFileSchema`). It has no rate |
| `backtest/results.json` | yes | The held-out result of the model, from `npm run train-backtest`. It is the source of the numbers below |
| `data/backtest/` | no (`/data/` is ignored) | Raw recordings, compressed (`*.json.gz`): pool lists, merged 5-minute candles of each pool, token info, trades, and the state of the recorder (calls used, pools done) |

The table has no raw responses. Rebuild it from the raw recordings with no CoinGecko call.

## Config

Everything is in `packages/core/src/backtest/config.ts` (`BACKTEST_*` variables, typed, with the
limits). The thresholds, windows, horizon and band edges are the ones of the detector and the grader.
Coefficients and the confidence threshold of the model are in `backtest/model.json`; they are not here.

## The model and its result

`npm run train-backtest` fits one small model for each call on the `train` rows and measures it once on
the `test` rows. The code is in `packages/core/src/grade/model/`.

**Method.**
- Each call is a ridge logistic regression with one head for each class against the rest. A figure is
  standardized with the mean and deviation of the train rows. A missing figure counts as the mean.
- The 23 figures are as of the move (`model/features.ts`). Those in the direction of the move are signed,
  so a positive value is "with the move" for up and down moves alike.
- The penalty of each call is chosen by the log loss of forward-chaining folds inside `train`. A fold is
  fitted on earlier rows only, less the label hour.
- The direction threshold is the lowest confidence at which the out-of-fold calls of `train` reach
  `BACKTEST_MODEL_TARGET_PRECISION` (0.9) with at least `BACKTEST_MODEL_MIN_CALLS` (30) calls. If no
  confidence does, there is no threshold and no direction is ever stated.
- The rug and exhaustion filter takes back "this up move goes on". Its cuts come from the train rows, and a
  cut is kept only where at most `BACKTEST_MODEL_FILTER_MAX_CONTINUED_SHARE` of the up moves beyond it went on.
- The `test` rows are used once, for the numbers below. Nothing was tuned on them, and no `train` rate is shown.

**Result on the held-out rows** (989 graded moves, 1 December 11:45 UTC to 9 December 08:05 UTC, 9 distinct
days; 1,722 train rows; edges: flat under 2.87%, large from 10%, crash at 28.79% drop). The interval is 95%
(Wilson). The gain is the rate minus the highest of the three baselines (train majority, test majority, coin
flip). `gain low` is the same from the low end of the interval. `results.json` holds both as shares of rows
(`gain` 0.113 for size) and the test majority as `heldOutMajority`; the pages and this page show them as percents
and points with two decimals.

| Call | Hit rate | Always-majority of train | Always-majority of test | Coin flip | Gain | Gain low | n |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Size (flat / small / large) | 57.63% (54.53 to 60.68) | 29.93% (`small`) | 46.31% (`large`) | 33.33% | +11.32 | +8.22 | 989 |
| Risk (crash / no crash) | 88.57% (86.44 to 90.41) | 85.04% (`no_crash`) | 85.04% (`no_crash`) | 50.00% | +3.54 | +1.41 | 989 |
| Direction (continued / reversed) | no strong call | 38.62% (`reversed`) | 38.62% (`reversed`) | 50.00% | none | none | 989 |

- **Headline: the size call.** It has the largest gain over the highest baseline. The class of train that is
  most frequent (`small`, 29.93%) is not the most frequent class of the test rows (`large`, 46.31%), so against
  the train majority alone the gain would read +27.70. The product uses the stricter baseline: +11.32.
- **Risk** is better than "no crash" by 3.54 points on these held-out moves. It says "crash" 101 times and is right 68 times
  (67.33%). The test rows hold about 148 crashes, so it finds about 46% of them. The gain is small.
- **Direction.** No confidence of the train rows reached 90% precision, so the threshold is null: **no
  direction is stated, coverage is 0%, and every note says "direction unclear"**. The model has no skill
  here. Ranking the held-out rows by its confidence, its top rows are right at about the rate of a coin
  that only chooses between going on and turning, and below the 76.24% that a row can reach at most (a row that
  ends flat is a miss):

| Coverage (top rows by confidence) | Precision | 95% interval | Rows |
| --- | --- | --- | --- |
| 20% | 47.98% | 41.13 to 54.91 | 198 |
| 40% | 47.98% | 43.10 to 52.90 | 396 |
| 60% | 47.31% | 43.32 to 51.33 | 594 |

  A threshold of the best train precision, which does not reach the target, was tried once in the first run: 48
  calls, 39.6% right. It is below a coin flip. For that reason a threshold that misses the target is
  not kept.

**Figures of the recording day.** The same run with `today` figures (reserve, holders, top-10 share,
authorities) added gives size 56.32%, risk 88.88% and no direction threshold, with the same coverage points
at 46.97%, 48.23% and 48.15%. They add nothing that is not noise, so the model in `model.json` does not read them.

**Limits.**
- The 9 test days are not independent: a market-wide move shapes many pools in one day. The intervals
  above treat the rows as independent, so they are too narrow.
- Liquidity removed, holder concentration at the move, authorities at the move and exact-split bot trades
  are not in the data (see "What the model may use"). The risk call cannot read them, and the note cannot
  state them as the sign of a risk from this model.
- The table holds 46 days of one market regime. The size call mostly says that a volatile pool stays
  volatile; it is not a claim about a different regime.
