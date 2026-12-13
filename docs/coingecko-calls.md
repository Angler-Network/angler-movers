# How CoinGecko API is used, in detail

The [README](../README.md) has the short version. This page has every route, the cache and the call budget.

Powered by [CoinGecko API](https://www.coingecko.com/en/api/). CoinGecko data is the core of this agent: the movers, the price action, the liquidity, the holders, the trades before the news and the grading candles. The client is in `packages/core/src/sources/coingecko`. Every response is validated with a Zod schema. The network is `solana`.

| Route | What it gives | Used for |
| --- | --- | --- |
| `/coins/markets` (the category in `COINGECKO_MARKETS_CATEGORY`, and the `stablecoins` category; 1h and 24h change) | Solana coins by market cap, with price change | The move detector: the category without stablecoins, largest change first |
| `/onchain/networks/solana/trending_pools` | Trending pools and their base tokens | A second trigger for the detector. The pools in scope for the trade buffer of the "Early buyers are active" notes. |
| `/onchain/networks/solana/tokens/{address}` | Price, 24-hour volume, market cap (or fully diluted value) | Figures in a note. Followed wallets and tokens. |
| `/onchain/simple/networks/solana/token_price/{addresses}` (`COINGECKO_PRICE_BATCH` mints per call) | USD price of many mints | Wallet follow only, when a wallet holds more mints than `WALLET_MAX_MINTS`: it ranks the holdings by value. No figure in a note comes from it. |
| `/onchain/networks/solana/tokens/{address}/pools` | The pools of a token: liquidity, and `pool_created_at` | The liquidity figure. The "new pool" line of a move with no matching Angler news. The pool choice for the routes below: the most liquid pool of the token that traded in the window of the move (volume over zero) and holds at least `MOVE_MIN_VOLUME_SHARE` of the volume of the busiest pool, because a pool with reserve and no trades reports a price change of 0, and a pool with the most reserve and a few dollars of trades says nothing about the move. When no pool traded, the most liquid one. A move note names that pool and says why. |
| `/onchain/networks/solana/tokens/{address}/top_holders` | Share of the supply of the top holders (`COINGECKO_TOP_HOLDERS`; paid plan) | A holder figure. Without it, the note has none. |
| `/onchain/wallets/{address}/pnl?networks=solana` | Realized profit and loss of a repeat early buyer on Solana, and the number of tokens it traded (paid plan) | The CoinGecko line under a wallet of `/who-knew/buyers`. Without it, the wallet has no line. |
| `/onchain/networks/solana/tokens/{address}/top_traders` | The traders of a token ranked by realized profit: the line says when a repeat buyer is listed for a token of its events (paid plan) | "Top trader of X, number N in the list" in the same line. |
| `/onchain/networks/solana/tokens/{address}/info` | Token info | The fixture recorder only. No figure in a note comes from it. |
| `/onchain/networks/solana/pools/{pool}/ohlcv/hour` | Hour candles | The high and the low over the 6 and 24 hour windows of a move |
| `/onchain/networks/solana/pools/{pool}/ohlcv/minute` | Minute candles (`aggregate`, `before_timestamp`) | The high and the low over the 1 hour window of a move (5-minute candles). The price after the news in a Who knew note. The two prices of a grade. |
| `/onchain/networks/solana/pools/{pool}/trades/range` (`from`, `to` as UNIX seconds, `per_page` 300, `cursor`) | The trades of a pool between two times, newest first: side, USD value, wallet (`tx_from_address`), transaction, time. No limit on how long ago; a request spans 30 days at most. | The flow, the buyers and the baseline of Who knew notes. The buy and sell counts of a move note. |
| `/onchain/networks/solana/pools/{pool}/trades` | The latest trades (at most 300): side, USD value, wallet (`tx_from_address`), transaction, time | The rolling buffer of the "Early buyers are active" notes. |
| `/onchain/networks/solana/pools/{pool}/trades?trade_volume_in_usd_greater_than=` | Only the large trades. The same cap of 300 then reaches further back. | The large trades of a move with no matching Angler news. The buffer's second call. |
| `/coins/{id}` | The coin page: contract addresses, categories | Maps a coin to its Solana mint (news tags, markets). Leaves out stablecoins when a wallet is followed. |
| `/coins/categories` | Every category with its market cap and its 24 hour change | The category change item of a 24 hour move: the most specific category the coin lists that has a figure |
| `/insights?coin_id=` | CoinGecko's own short items about a coin (paid plan) | Up to `EVIDENCE_INSIGHT_MAX_ITEMS` insights posted inside the window of a move, newest first, stored as evidence and labelled as CoinGecko's. They are no news and no cause. |
| `/search` | Symbol to coin id | `movers explain <symbol>`, and the mapping of news tags |

`/coins/top_gainers_losers` is not used: it has no filter for one chain, so it cannot give Solana movers only. The `/onchain/.../new_pools` route is not used either: a new pool is found from `pool_created_at` of the token's pools.

Each result keeps the route that gave it and a public page (CoinGecko or GeckoTerminal). A figure in a note links to that page, so a reader can check it. The key never appears in a link.

### Cache

Live responses stay in memory for `COINGECKO_CACHE_TTL_SEC` seconds (default 120, at most 300). The trade poller and the range reads skip the cache, because they state how far their data reaches. With `DEMO_MODE=true`, the same client reads the responses recorded in `packages/core/fixtures/coingecko`.

### Call budget

The live instance has the hackathon key. `GET /key` on 8 December 2026 showed 500 requests a minute and 500,000 call credits a month, which is about 694 calls an hour for a whole month. The numbers below come from the defaults in `.env.example`. We computed them from the code and did not measure them on the live instance.

| Source of calls | Calls an hour at the defaults |
| --- | --- |
| Trade buffer of the "Early buyers are active" notes (`whoknew watch`): each poll reads the trending pools, the pools of each followed token, and two calls (trades, large trades) for each of at most `PRENEWS_MAX_POOLS` (10) pools, every `PRENEWS_POLL_INTERVAL_SEC` (300) seconds | about 250, plus 12 for each followed token |
| One Who knew analysis: the token's pools (1 call), then for each of at most `PRENEWS_POOLS_PER_TOKEN` (2) pools one candle call and one range call for each 300 trades of the 30 minutes (one on a usual pool, at most `COINGECKO_TRADES_RANGE_MAX_PAGES`, 10) | 5 on a usual news item, at most 23 (1 + 2 x (1 + 10)), at `WHOKNEW_MAX_PER_HOUR` (30) analyses: about 150 usually, at most 690 |
| One backfill (`whoknew backfill`, 30 days, a one-off) | at most `WHOKNEW_BACKFILL_MAX_CALLS` (3,000). Measured on 11 December 2026: 2,477 news items of the 50 coins of the Solana category, 207 notes, 1,520 CoinGecko calls over three runs (about 7 a note) |
| Tag mapping of each news item (`/search` and `/coins/{id}`) | 1 search, and 1 coin page for each ranked candidate of the symbol |
| Move detector (`watch`): markets (2 calls), trending pools, a token and pools call for each followed token, a coin call for each market mover over the threshold, every `WATCH_INTERVAL_SEC` (300) seconds | at least 36 |
| Evidence of one new move: token, pools, top holders, hour candles, trades; plus large trades for a move with no matching Angler news | 5 or 6 for each move |
| Grading: one 5-minute-candle call for each due note, at most `GRADE_MAX_PER_RUN` (20) a run | one for each note an hour after it |

With no followed token and few moves, the total is about 300 calls an hour, and about 450 on a busy news hour at the cap with usual pools. The rate limit of 500 a minute is far away. The monthly credit is the limit to watch. Lower the pool count (`PRENEWS_MAX_POOLS`), raise `PRENEWS_POLL_INTERVAL_SEC`, or lower `WHOKNEW_MAX_PER_HOUR` to spend less.

### Attribution

The agent follows the [CoinGecko attribution guide](https://brand.coingecko.com/resources/attribution-guide). The guide allows one line for CoinGecko data and for GeckoTerminal onchain data. Every place that shows this data, an empty page of the Who knew views included, also shows "Powered by CoinGecko API", with a link to <https://www.coingecko.com/en/api/> (`COINGECKO_ATTRIBUTION_URL`):

- the end of each rendered note: terminal, MCP result, Telegram and Discord post;
- the foot of the web view;
- the output of `movers follow`.

Each source badge in a note names its provider (CoinGecko, Angler or Solana) and links to the page behind the figure: a CoinGecko page for coin data, a GeckoTerminal page for pool data.
