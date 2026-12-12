# Angler Movers

**Who knew? The trades before the news, for every Solana token.**

When news about a Solana token comes out, the agent shows who bought and sold in the minutes before it, how unusual that was, and what the price did next. Every figure links to the data behind it. It also watches sharp price moves and explains them. Powered by [CoinGecko API](https://www.coingecko.com/en/api/).

[Live instance](https://movers.angler.network) | [Run it](#run-the-demo) | [What to check](#what-to-check) | [Demo script](docs/demo-script.md)

![A Who knew note in demo mode with the sheet of a figure open: the transactions that add up to it and the API call](docs/screenshots/whoknew-note.png)

```sh
git clone https://github.com/Angler-Network/angler-movers.git && cd angler-movers && npm ci && npm run demo
```

The command needs Node.js 26 and no key. It prints the Who knew note of a recorded news item: the verdict, a table, the buyers and the numbered sources. With `--markdown`, or when the output is piped, it prints the full Markdown note with a link on every figure. `explain`, `whoknew buyers` and `whoknew active` print the same layout in a terminal (the finding first, a table where there is one, numbered sources) and Markdown with `--markdown` or when piped.

## What to check

| Requirement | What the agent does | Where to check it |
| --- | --- | --- |
| An original question | Reads the trades of a token's pools before each news item, and states what was bought, by which wallets, and what the price did after | `npm run demo`; the [Who knew](#who-knew) section |
| CoinGecko data | Pools, trades (including the trades range route), OHLCV, token info, top holders, gainers and losers, trending pools | [How CoinGecko API is used](#how-coingecko-api-is-used) |
| Solana | Reads the receiving wallet of each listed buyer from the transaction, and the mint and freeze authority | [How Solana is used](#how-solana-is-used) |
| Grounded figures | The model writes placeholders, never a digit; a check rejects a figure with no stored source | `packages/core/src/note/grounding.test.ts` |
| Honest results | Grades every call against candles. The direction call is not stated because it did not beat chance | The `/grades` page of the web view |
| Runs with no key | Demo mode replays recorded data in this repository | [Run the demo](#run-the-demo) |
| Survives a failing service | The home page names the paused part and keeps the data cards; `/api/health` reports each service | `/api/health` |
| Readable by agents | MCP tools with a verdict and a page on each result; read-only JSON routes with OpenAPI; `/llms.txt` | [docs/agents.md](docs/agents.md) |

## Who knew?

This is the headline feature. When news about a Solana token comes out, the agent reads the trades of the token's top pools before the article was published. It gives the buy and sell volume, the number of trades and wallets, and the largest buyers. It compares them with the earlier flow of the same pool. Each wallet and each transaction links to an explorer. The note also shows what the pool price did after the news.

The wording is fixed. The note names "buyers before publication" and "repeat early buyers". It never says that anyone traded on inside information. It does not show who owns a wallet or why it traded.

Coverage: the agent reads the window and the 15 minutes before it with the CoinGecko trades range route (`/onchain/networks/solana/pools/{pool}/trades/range`, absolute `from` and `to`, cursor paging). The route needs a paid plan (the Analyst plan or higher; the hackathon key is one). It works for news that is days old. Every note states the time window that its trades cover. A read that a busy pool cuts at `COINGECKO_TRADES_RANGE_MAX_PAGES` pages of 300 trades says so, and the note shows its figures as partial.

## Run the demo

Demo mode runs on data recorded in this repository. It needs no key and no account. You need Node.js 26 and npm (the `.nvmrc` file names the version). This prints the Who knew note of the recorded news item:

```sh
git clone https://github.com/Angler-Network/angler-movers.git && cd angler-movers && npm ci && npm run demo
```

The command prints a Markdown note with a link on every figure. [Quick start](#quick-start-demo-mode) has the other commands and the web view.

Built for the [Long Tail hackathon](https://superteam.fun/earn/hackathon/long-tail) (CoinGecko API x Superteam), AI Agents track. Powered by [CoinGecko API](https://www.coingecko.com/en/api/).

## What it looks like

All four pictures are demo data: the production build in demo mode, from the recorded data, taken on 12 December 2026 with Playwright at the current `main`, in the dark theme (the design of the site). The "Demo data" label in the header of each picture says so. The live instance (<https://movers.angler.network>) shows other notes, because its data changes.

The home page on a 1280 px screen. The status line says demo mode runs no agent. Under it the page leads with a Who knew note about ETCHY: the verdict "Unusual buying before", the count of buyers before publication, the news item and when it was published, the USD bought and sold in the 15 minutes before it, and the price change after. "Moving now" lists the moves (PUMP, PQC, QI, ANSEM): each card has the change and its period, a label for what the data shows next to the move ("Seen with news", "Cause not known"), the volume and liquidity of the top pool, and a link to the move note. A filter field narrows the list, and the box "Your tokens" at the end previews the tokens a wallet holds.

![The home page in demo mode: the status line, the lead Who knew note about ETCHY, then the move cards and the wallet box](docs/screenshots/home.png)

A Who knew note about ETCHY with the sheet of a figure open. Behind the sheet: the verdict and its sentence, the key facts, the chart of the USD bought and sold in each minute around the news, and "Buyers before publication" (1 buyer in this pool, 2 more in other pools). The sheet is what a click on the figure "Bought" opens: its value, the 10 transactions of the window that add up to $1,173.95 (time, side, wallet, USD, explorer link), and the CoinGecko API call that returned them, without the key.

![A Who knew note in demo mode with the sheet of the figure "Bought" open: the transactions that add up to it and the API call](docs/screenshots/whoknew-note.png)

The token page of ETCHY (the search icon in the header opens the search for a symbol or a mint). It shows the token with its mint and a copy control, and the Who knew notes about it as the same rows the list shows. A token with no note says why it has none, and in demo mode that the feed was not read.

![The token page of ETCHY in demo mode: the mint with a copy control and the Who knew note about the token](docs/screenshots/token-page.png)

The track record page on a 390 px phone screen: how often the calls on size and on risk were right, each against the best simple rule, one line on the direction ("not stated, it did not beat chance"), and the last graded notes with the price source of each grade. The method is one link away.

![The track record page on a phone: the size and risk rates against their baselines, the direction line and the last graded notes](docs/screenshots/track-record-phone.png)

A move note has no picture here; `npm run movers -- explain PUMP` prints one, and the "Read the note" link of a move card opens it in the web view.

## Quick start (demo mode)

Demo mode runs on data recorded in this repository. It needs no key, no account and no `.env` file. Every `npm run movers -- <command>` prints `.env not found. Continuing without it.` on stderr; `npm run demo` does not. This is normal. Demo mode answers only for the recorded tokens and the recorded news item.

You need Node.js 26 and npm. The `.nvmrc` file names the version.

```sh
git clone https://github.com/Angler-Network/angler-movers.git
cd angler-movers
nvm use
npm ci
```

`packages/core/fixtures/manifest.json` lists what is recorded. Read the symbols, the Who knew news id and the demo wallet from it:

```sh
node -p "const m = JSON.parse(fs.readFileSync('packages/core/fixtures/manifest.json', 'utf8')); [m.tokens.map((t) => t.symbol).join(' '), m.whoknew.newsId, m.whoknew.symbol, m.wallet].join('\n')"
```

The output has four lines: the token symbols, the news id of the Who knew event, the symbol of its token, and the demo wallet. When the set was recorded on 12 December 2026, they were `QI ANSEM PQC PUMP`, `1202906`, `ETCHY` and `3J6jmxqnNcun9VAtNx2v4E7GqkMm4E8WRg8cT7KokoY6`. A new recording changes them: the manifest is the source. In the manifest, `PUMP` has `"silent": true`: it is the move with no news in the Angler feed.

Run the commands with values from the manifest:

```sh
SYMBOL=$(node -p "JSON.parse(fs.readFileSync('packages/core/fixtures/manifest.json', 'utf8')).tokens[0].symbol")
SILENT=$(node -p "JSON.parse(fs.readFileSync('packages/core/fixtures/manifest.json', 'utf8')).tokens.find((t) => t.silent).symbol")
NEWS_ID=$(node -p "JSON.parse(fs.readFileSync('packages/core/fixtures/manifest.json', 'utf8')).whoknew.newsId")

npm run movers -- whoknew "$NEWS_ID"   # the Who knew note of the recorded news item
npm run movers -- whoknew buyers       # repeat early buyers (the demo set has none)
npm run movers -- whoknew active       # early buyers are active (the demo set watches no wallet)
npm run movers -- explain "$SYMBOL"    # a move note, with a link on every figure
npm run movers -- explain "$SILENT"    # the silent move: no news in the Angler feed, so the note lists what the data shows
npm run movers -- notes                # the stored notes
npm run movers -- grade                # grade the stored notes against the recorded candles
```

Each command prints Markdown on the terminal. `explain` also stores its note in `data/`. The `explain` note ends with `Stored as note <id> (demo mode: recorded data).`

To see the web view, build the app and start it. Then open <http://localhost:3000>. While the store is empty, the home page lists every recorded move, the silent one too. Once `explain` has stored a note, it lists only the stored notes. So the silent move shows only after `explain "$SILENT"`.

```sh
npm run build -w apps/web
npm run start -w apps/web
```

| Page | What it shows |
| --- | --- |
| `/` | The moves: the stored notes, or the notes built from the recorded data while the store is empty |
| `/who-knew` | The Who knew notes. Each card says how many buyers before publication the note lists ("3 buyers before publication"), or the smallest total a wallet needed to be listed ("No buyer above $100.00"). The home page leads with the highest scoring note of the last `WHOKNEW_LEAD_HOURS` hours whose verdict says unusual buying or selling (the score below), and with the newest note that lists a buyer ("The latest note") when none of that time is flagged. The list can be put in order "Strongest first" and filtered to "Unusual flow" or "With a price move" (`?order=strongest&show=unusual`). `/who-knew/<news id>-<mint>` shows one; the news id alone (`/who-knew/<news id>`) opens it too. |
| `/who-knew/buyers` | The repeat early buyers |
| `/who-knew/active` | Early buyers that are active |
| `/grades` | The track record |

Stop the server with `Ctrl+C`.

## Live mode

Copy `.env.example` to `.env`. It has every variable with its default and a comment for each one. A blank value counts as unset. `.env` is ignored by git. Never put a real key in `.env.example`.

```sh
cp .env.example .env
```

Set `DEMO_MODE=false` and these variables:

| Variable | Needed | What changes |
| --- | --- | --- |
| `COINGECKO_API_KEY`, `COINGECKO_API_TIER` | Yes | All prices, pools, candles and trades come live from CoinGecko. The tier is `pro` (paid plan) or `demo` (free key). The top holders route needs a paid plan. |
| `LLM_API_KEY`, `LLM_MODEL` | Only to write a move note (`explain`, `watch`, the MCP tool `explain_token`) | A language model writes the move notes. The Who knew notes, `whoknew buyers`, `whoknew active`, `whoknew backfill`, `follow`, `notes`, `grade` and the web view never call it and run with the CoinGecko and Angler keys alone. See [Language model](#language-model). `LLM_PROVIDER` and `LLM_BASE_URL` choose the provider. For an OpenAI-compatible server the path is part of `LLM_BASE_URL`: most servers need `/v1` (`https://llm.example.com/v1`). A wrong path answers HTTP 401 or 404. |
| `LLM_MAX_CONCURRENCY`, `LLM_STREAM`, `LLM_CONNECT_RETRIES`, `LLM_RETRY_BACKOFF_MS` | No | How model calls run. At most `LLM_MAX_CONCURRENCY` (default 2, at most 3) run at once in one process; further calls wait, they do not fail. `LLM_STREAM` (default true) streams the reply, so a slow reply is not cut while it is written; `LLM_TIMEOUT_MS` is then the longest gap between two parts. A call that could not reach the model is tried `LLM_CONNECT_RETRIES` (2) more times, after `LLM_RETRY_BACKOFF_MS` (2000) and twice that. The error line names the cause and how long the call ran. |
| `ANGLER_API_KEY` | For news | News comes from the Angler API. Without the key, live move notes carry no news (they never mix live prices with recorded news), and `movers whoknew watch` stops with a configuration error. A key that Angler rejects (HTTP 401 or 403) stops it with one line that names `ANGLER_API_KEY` and exit code 1, so `restart: on-failure` and a health check see the failure. |
| `SOLANA_RPC_URL` | No | The default is the public Solana node. |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | No | Post notes to Telegram. |
| `DISCORD_WEBHOOK_URL` | No | Post notes to Discord. |
| `FOLLOWED_TOKENS`, `MOVE_THRESHOLD_PCT`, `MOVE_MIN_RESERVE_USD`, `MOVE_MIN_VOLUME_SHARE`, `WATCH_INTERVAL_SEC` | No | The move detector. A pool below `MOVE_MIN_RESERVE_USD` of reserve (default 10000 USD) is not read: a token with no larger pool gets no note. Of the pools that traded in the window, one with less than `MOVE_MIN_VOLUME_SHARE` (default 0.01, 1 percent) of the volume of the busiest pool is not the top pool. |

If a required variable is missing, the command stops and names the variable. It never prints the value of a key. `npm run movers` and the web view read `.env` in the repository root. The MCP server does not read `.env`. It reads only the environment that the MCP client gives it (see [MCP server](#mcp-server)).

## Features

### Move notes

The agent detects sharp moves on Solana tokens. It reads the CoinGecko Solana category without stablecoins, the trending pools and the tokens you follow (`FOLLOWED_TOKENS` and followed wallets). A token is a move when its change in a window is at least `MOVE_THRESHOLD_PCT` and at least `MOVE_USUAL_MULTIPLE` (3) times the usual change of the token over that window, which is the median over `MOVE_USUAL_DAYS` (7) days of hour candles of its top pool; a pool with under a day of candles has no usual range and the threshold stands alone. For each move it collects the price action, the liquidity, the holders, the onchain facts and the news, and writes a short note. Every figure and every claim links to the data or the article behind it.

- `movers explain <symbol|mint> [--window 1h|6h|24h] [--force]` writes one note now, for the window you give or the token's largest change. If the detector already wrote a note for the token and its window is not over, `explain` returns that note (for example a note written while a source failed). `--force` writes a new note anyway; the older one stays in the list. In demo mode a token has one recorded window; asking for another window prints which one and writes nothing.
- `movers watch [--once]` checks every `WATCH_INTERVAL_SEC` seconds, stores a note for each new move and posts it to the channels that are set up. A move is reported once. It skips a token that has a stored note whose window is not over, the rule `explain` uses, so `explain` then `watch` writes one note. In demo mode it skips the movers that have no recorded data and names them in one line.
- `movers notes` lists the stored notes. `movers post <note-id> --to telegram|discord` posts one.

Each move also gets a label from fixed rules over the stored items, with no model. It says what the data shows next to the move, never why it moved: "Seen with the market" when SOL moved the same way over the same window by at least `MOVE_MARKET_SHARE` (half) of the token's change, then "Seen with its category" when the CoinGecko category of the token (the most specific one it lists, from `/coins/categories`) moved the same way over 24 hours by at least that share, then "Seen with news", "Seen with a new pool", "Seen with large trades", and "Cause not known" when the data shows none. When the cause is news, the card does not repeat it with a second "News found" badge. SOL's change is an evidence item from the same markets list the detector reads; the category change is an item from `/coins/categories`, for 24 hour moves; CoinGecko lists no 6 hour change, so a 6 hour move has no SOL item; the category change is for 24 hour moves only, because CoinGecko lists no other.

Limits: the trade counts in a move note cover the period of the move, read with the trades range route up to a page limit (`COINGECKO_TRADES_RANGE_MAX_PAGES`, 300 trades a page). On a busy pool the read starts after the period does, and the note states the time range it covers. A note states a cause only when the data shows one. When it does not, it says so.

### Silent movers

Some tokens move with no news. When the Angler feed has no item about a moving token in `SILENT_NEWS_WINDOW_SEC`, the note gets a "Silent move" section. An item is about the token by the same subject rule as a Who knew item (`WHOKNEW_SUBJECT_FIELDS`): the token is a primary entity and the subject of the title or of the first sentence of the summary. An item that only tags the token, such as a horoscope about the planet Jupiter tagged JUP, is not news about it: the move note leaves it out and a section "News that only mentions the token" counts how many were left out. The silent section says "no news in the Angler feed in" that window and gives the number of items about the token. It never says that no news exists. The count comes from an Angler API request that needs a key, so the source links the public Angler news feed (`ANGLER_NEWS_PAGE_URL`; no page of one coin exists) and keeps the request, without the key, as its endpoint. A read that times out or gets HTTP 429 or 5xx is tried once more after `ANGLER_RETRY_DELAY_MS` (default 2000). If the Angler feed still cannot be read (a failed call or no key), the move is not called silent. The note then has a "News not checked" section that says the feed could not be read and why (for example "Angler is not answering (HTTP 500)"), and the log names the setting to check (for a rejected key, `ANGLER_API_KEY`).

The section lists the onchain facts that the data shows, each with its source:

- a pool created shortly before the move;
- the large trades in the window of the move: count, value, buy and sell split, and the time range they cover;
- the share of the supply that the top holders own;
- the current liquidity of the top pool. CoinGecko has no liquidity history, so the section states the current reserve and no change.

The section lists candidates and does not claim a cause. A fixed template writes it, not the model. `SILENT_*` in `.env.example` set the limits.

### Repeat early buyers

A wallet is a repeat early buyer when it was among the largest buyers before the publication of more than one news item. `movers whoknew buyers`, the MCP tool `repeat_early_buyers` and the page `/who-knew/buyers` list them. The list is computed from the stored Who knew notes each time, so it keeps no state of its own. A wallet is ranked by the number of distinct news items.

Each event shows the USD bought (a lower bound when a pool is described by its large trades only), the largest single transaction linked to the explorer, the window, and whether the trade data holds the whole window. The list reads the newest `WHOKNEW_REPEAT_MAX_WINDOWS` notes and says how many more exist. Under each wallet the page adds a CoinGecko line when the key allows it: its realized and unrealized profit and loss on Solana together (neither when CoinGecko gives no unrealized figure), said to cover the whole wallet and not the trades of the list, with the share that is stablecoin (`WHOKNEW_STABLE_MINTS`, from `WHOKNEW_STABLE_SHARE`) and a hint of a router or a bot when the figure is over `WHOKNEW_PNL_OUTSIZED_RATIO` times what the wallet bought; and whether it is a top trader of a token of its events. Each figure links its source and is stored for `WHOKNEW_WALLET_LINE_TTL_SEC`; one page makes `WHOKNEW_WALLET_LINES_MAX_CALLS` CoinGecko calls at most, and a wallet past that limit has no line. A trader list says who profited, not why: the line is no sign of what the wallet knew.

Limits: it shows what the trade data holds. It does not show who owns a wallet or why it bought. The recorded demo set holds one event, so the demo list says that no wallet repeats.

### Early buyers are active

A note "Early buyers are active" says that a wallet from the repeat early buyers list is buying a token now, in a pool that the agent buffers, while the Angler feed holds no item for that token in `EARLY_ACTIVE_NEWS_WINDOW_SEC`. `movers whoknew active`, the MCP tool `early_buyers_active` and the page `/who-knew/active` show the stored notes. `movers whoknew watch` writes them: it runs the check after each trade poll and posts each note to the channels that are set up.

A note gives the purchases (USD, transaction, time), the earlier events of the wallet, the Angler check ("the Angler feed returned 0 items that have this token as their subject in the window", by the same subject rule as a Who knew item) and the range that the trade buffer covers. Only buys of at least `EARLY_ACTIVE_MIN_BUY_USD` count. A purchase is reported once. A token gets at most one note per `EARLY_ACTIVE_TOKEN_COOLDOWN_SEC`. The agent reads the Angler feed at most `EARLY_ACTIVE_MAX_PER_HOUR` times an hour.

Limits: only buffered pools are read, and only the trades that the buffer holds. The data does not show who owns a wallet or why it traded. The recorded demo set has no repeat wallet, so the demo page says that no wallet is watched and shows no made-up purchase.

### Backfill and ranking

`npm run movers -- whoknew backfill [--days 30] [--max-calls 3000]` writes a Who knew note for the Angler news of the last days (30 at most) about the coins of the Solana category, by the same rules as the watcher and with the trades range route. It reads the news of each coin in slices of three days, oldest first, so a story is merged into its first item. It stops once it has made `WHOKNEW_BACKFILL_MAX_CALLS` calls to CoinGecko (3,000 of the 500,000 a month) and keeps what it has done in `whoknew-backfill.json`, so a rerun goes on where it stopped. It prints the items read, the notes written, how many events already had a note, one line for each event that got none (`No note for news 123 ETCHY: <reason>`), and the CoinGecko calls it made. A failure of the Solana node prints once, in plain words, with the setting to change. It needs live mode and `ANGLER_API_KEY`; set `ANGLER_NEWS_LIMIT=200` to read a full slice.

Each note stores two more figures: the net flow of the window (buys minus sells) and the volume of the window against the period before it, as a ratio. The score of an event is read from stored figures only: its flow (the ratio, weighed by how one-sided the trading was, and zero under `WHOKNEW_UNUSUAL_MIN_USD`) plus `WHOKNEW_SCORE_PRICE_WEIGHT` points for each percent of price change in the hour after. Selling counts as much as buying. `createWhoKnew(...).ranked()` returns the notes by score with two flags, `unusual` (the verdict says unusual buying or selling) and `priceMove` (a change of at least `WHOKNEW_PRICE_MOVE_PCT`); `strongest()` returns the highest score among the notes flagged `unusual` in the last `WHOKNEW_LEAD_HOURS` hours. A score says how far the flow was from normal. It does not say why anyone traded.

### Who knew watcher

`movers whoknew <news-id|symbol|mint>` prints the stored Who knew notes of a news id (digits) or of a token. `movers whoknew watch` writes them as news arrives:

1. It listens to the Angler realtime channel and polls the news list as a fallback. On start it first reads the news of the last `WHOKNEW_BACKFILL_HOURS` hours (24; 0 turns it off) once, newest first, through the same rules, `WHOKNEW_MAX_PER_HOUR` and the decided ids, so a new data folder holds notes at once. A note for older news reads its window with the trades range route, so its coverage does not depend on how long ago the news came out. One start reads at most `WHOKNEW_BACKFILL_MAX_ITEMS` items (20,000, newest first), about 70 MB: a page of 200 items costs about 700 KB, and the 24 hours of a busy feed hold about 18,000 items. When the start ends it logs one line: the items read, the time of the oldest one, the events sent to analysis, the items already decided and the tags skipped, by reason.
2. It maps each news tag to a Solana mint through CoinGecko. A tag is not an identity. A tag maps only when four rules hold. The coin is the best ranked coin of the name that Angler gives. The coin is native to Solana. The coin is the subject of the news: its name or symbol is a whole word in the title or in the first sentence of the summary. A coin named further down is mentioned in passing, and the item is skipped. The coin is also the primary subject in Angler's `entities`, and no entity of another type or another coin with the same symbol or name is primary: the headline "META launches a model" is about Meta Platforms, not about the META token, and the item is skipped as `META is Meta Platforms here`. An item with no entities, or with entities that carry no role (a recording made before roles were kept), is judged by the title and the first sentence alone. Each pass (the start, every poll, the demo replay) prints one line for the tags it skipped, by reason ("whoknew: skipped 41 tags (no Solana mint 30, not the subject 8, ...)"). `MOVERS_VERBOSE=true` also prints one line per skipped tag with its reason, and the internal errors of the realtime channel.
   An item is not an event, and is skipped with its reason, when: its title reads as a price alert or a market recap (a stated percent move over a period, "daily market update"), an explainer ("What is ..."), or a promotion (airdrop, giveaway, trading contest). Angler has no field for the kind of an item, so these are title patterns, set in `packages/core/src/arrival/env.ts`; the other signals are Angler's entity roles and its `is_unique` flag. The coin is a stablecoin by any CoinGecko category ending in "stablecoin", also when it is native to Solana. A second item about the same token with the same title (letters and digits) or the same link within `WHOKNEW_DUPLICATE_WINDOW_SEC` (30 minutes) is merged into the first event, and the repeat early buyers count one story once. When the note is due, a post in another language is read again for the English title that Angler adds some minutes later. When Angler adds none, the card keeps the original title, tags it with its language ("Chinese") and shows Angler's English summary under it.
3. It reads the token's pools, waits `WHOKNEW_ANALYSIS_DELAY_SEC`, then stores the note, prints one line and posts the note. Each news item prints `news arrived: KMNO, news 1256824, published <time>: <title>`. The note prints `note written: KMNO, news 1256824, 1 buyer before publication, whole window covered`: the buyers listed and how much of the window the trade data covers, or why no trade is shown.
4. The price after the news is measured over a fixed horizon from the publication (`WHOKNEW_AFTER_HORIZON_SEC`, 60 minutes): from the first minute candle that starts at or after it to the last candle that ended within the horizon. A pool with no trade has no candle for that minute, so the first candle can start well after the news; the note gives the range and the number of candles. A note written before the horizon ends says so, and the watcher reads the candles of each pool again once, after the horizon (one more OHLCV call per pool), and replaces only the price-after part of the stored note (the buyers and the coverage stay as they were posted), without posting it again. If the read fails, the note is kept and the read is tried again (`WHOKNEW_REFRESH_TRIES`, `WHOKNEW_REFRESH_RETRY_SEC`). The page, `movers whoknew` and the MCP tool say when the price after was read again.

A token with no stored note gets an answer that says why (the CLI prints it as its one error line and exits 1; the MCP tool returns it as a normal result, with no error flag): CoinGecko ranks no such token, or the Angler feed holds no item about it in the last `SILENT_NEWS_WINDOW_SEC` that passes the subject rule (with the count of items that only mention it), or it holds some and their news ids are named. In live mode, `movers whoknew <news-id>` for a news id with no note reads the item from Angler and analyses the pools now. In demo mode, `whoknew` answers for the recorded news item and `whoknew watch` replays the recorded news.

The event page leads with the news and why it is linked to the token (the Angler tag and the coin it names, and the quoted words where the symbol or name stands in the title or summary), then one card per pool, then the grounded text. The stored figures sit in a closed group, per pool, with times in UTC.

Each note and each card opens with a verdict: one sentence and a label, built by a fixed template from the stored figures (the model writes none of it). The label is "Unusual buying before" when buys are at least `WHOKNEW_UNUSUAL_RATIO` (3) times sells, at least `WHOKNEW_UNUSUAL_MIN_USD` (1000) and not below the buys of the period before; "Unusual selling before" is the mirror; else "Nothing unusual". Where the data does not hold the whole window and the period before it, the label says "Not enough data".

A wallet is listed as a buyer only if it bought at least `WHOKNEW_MIN_BUY_USD` (100) and at least `WHOKNEW_MIN_BUY_SHARE` (2%) of the buys of the pool in the window, and bought more than it sold there; otherwise the note says that no wallet did and gives the floor it used. Signers that credited one receiver (the wallet that got the token, read from the transaction) are one buyer, with the sum they credited. A signer whose own trades in the window show many trades a minute (`WHOKNEW_BOT_TRADES_PER_MIN`), buys and sells on both sides (`WHOKNEW_BOT_SIDE_TRADES` each), or many buys of one amount (`WHOKNEW_BOT_EQUAL_AMOUNTS`) is tagged, listed after the others, and left out of the repeat early buyers and of the "Early buyers are active" notes. The tag says what the trades show; it does not say who runs the wallet. For each listed buyer the note shows what the same signer sold in the same window (USD and number of sells). A wallet that sold as much as it bought, or more, is listed apart as "bought and sold in the window" with both figures, and is left out of the repeat early buyers. The repeat early buyers list uses the same minimum and keys on the wallet that received the token, or on the signer, marked as such, where the transaction could not be read.

Limits: the window before the news is `PRENEWS_WINDOW_SEC` (15 minutes) and the baseline is the window before it. A note compares with the baseline only when the data holds both windows. A news item that is only seconds old is read up to `PRENEWS_INDEX_LAG_SEC` before now, because the route can trail the chain, and the note says when its data ends. The demo recording holds the range route's answer for the window, so the demo note covers it.

### Self-grading

A note states three calls about the next hour, each from a small model fitted on past moves (`docs/backtest.md`; the models read figures of the pool, never words):

- Size: will the hour be flat, small or large.
- Risk: will the lowest price of the hour be a sharp drop under the price of the note. The note names the signs that drove the call, each a stored item.
- Direction: does the move go on or turn. It is stated only when the model is strong on it; otherwise the note says "direction unclear", and the size and risk calls still stand.

The models are trained on the backtest table (`backtest/moves.jsonl`, `npm run train-backtest`): one-vs-rest logistic regressions on figures read from the candles of the pool as of the move, with coefficients in `backtest/model.json` (`GRADE_MODEL_FILE`) and the held-out results in `backtest/results.json` (`GRADE_RESULTS_FILE`). A note computes the same figures from the live candles of its pool with the function the recorder used for the table, so training and use cannot differ. The size edges (flat under 2.87%, large from 10%) and the crash size (a lowest price 28.79% under the price of the note) are `BACKTEST_SIZE_FLAT_PCT`, `BACKTEST_SIZE_LARGE_PCT` and `BACKTEST_CRASH_PCT`; they were chosen on the earlier moves, never on graded notes. Each sign a call names is a stored item of the pool's candles, linked like any other figure. The section ends with two lines: how often the size and risk calls were right on the moves held out from the fitting, each beside its better baseline, and that the model never stated a direction on them; and the limits (the period of past moves it was fitted on, one market regime, the candles it reads, not advice). Each figure of those lines is a stored item read from `backtest/results.json`, linked to the track record page when `NOTE_BASE_URL` is set (else to the file, `GRADE_RESULTS_URL`).

Held-out result of the committed models, on 989 moves of 9 days after the moves they were fitted on: size is right in 57.6% (the class most common in the earlier moves would score 29.9%, but "large" was most common in these, 46.3%, so the gain is 11 points over always calling "large"); risk is right in 88.6% against 85.0% for always calling "no crash" (4 points); the direction beat no baseline at any threshold, so it is never stated and every note says "direction unclear". The page says so, and does not hide the weak result behind the stronger one.

One hour later (`GRADE_DELAY_SEC`) `movers grade` reads the 5-minute candles (`GRADE_CANDLE_MINUTES`) of the same pool from CoinGecko, compares the price at the note with the price at the end of the hour, and grades each call on its own class. `movers watch` runs the same step after every pass.

The page `/grades` shows, for each call, its rate against the baselines: always calling the class most common in the moves the model was fitted on, always calling the class most common in the moves tested, and a coin flip between the classes the call chooses between. The gain is measured against the highest of the three. It leads with the call that gains most over its baseline, not the one with the highest rate; when no call beats its baselines it says so. The first card is the held-out test: moves later than every move the model was fitted on, measured once, with the sample size and, for the direction, the share of moves where it was stated (coverage). A rate on the fitted moves is never shown. The live record of graded notes follows, then the record of the earlier rule (one direction and a size band, until 9 December 2026: 24 of 40 right), apart from the new calls.

Limits: a pool has no candle in a minute with no trades. The agent never fills such a gap: a note with no usable candle is ungraded and is not counted. One pool per note, a small sample. The hit rate says how often the rule was right, not that it makes money. In demo mode `grade` grades the recorded notes against recorded candles of an earlier hour, and says so. A live rate and its baselines show from `GRADE_MIN_RATED` (10) graded calls; below that the page says the sample is too small. In demo mode the live record says it shows recorded notes. The held-out moves are many pools on few days, so they are not independent, and the sample is the pools CoinGecko lists today, so pools that died are under-represented. Until 8 December 2026 the earlier rule expected a flat hour when the latest trades disagreed with a move, and was right in 0 of 17 graded notes.

### Wallet follow

`movers follow <wallet>` reads the public token accounts of a Solana wallet and follows the CoinGecko coins in it. It needs the address only. It signs nothing and holds no key.

- It keeps the `WALLET_MAX_MINTS` most valuable holdings: token amount (in whole tokens, by decimals) times the CoinGecko USD price, and by token amount alone where CoinGecko has no price. It resolves each mint to a CoinGecko coin. A mint that is not a CoinGecko coin is counted and never followed.
- It leaves out stablecoins: a coin with a CoinGecko category that ends in "Stablecoin" or "Stablecoins" ("Stablecoins", "Bridged Stablecoin", "EUR Stablecoin") is not followed. The Wormhole USDT is one of them.
- If CoinGecko rate limits one mint, the command counts that mint and goes on.
- If CoinGecko limits or garbles every lookup and no coin is followed, the command says how many held tokens it could not look up and why, never "No CoinGecko coin to follow", and exits with code 1.
- It stores the result in `followed-wallets.json` in `MOVERS_DATA_DIR`. `watch` and `whoknew watch` read it on every pass.

The "Follow a wallet" field in the web view is a preview. It shows what `movers follow` would follow when it can look up every held token, stores nothing and has its own limits, because any visitor can start it: it reads at most `WEB_WALLET_MAX_ACCOUNTS` token accounts, spends at most `WEB_WALLET_MAX_LOOKUPS` CoinGecko calls, runs one preview at a time and waits `WEB_WALLET_COOLDOWN_SEC` seconds between two. When the limits stop it before every held token is looked up, it says "Looked up N of M tokens: K CoinGecko coins found so far" and never "Would follow": the coins it found are the first ones it read, not the list `movers follow` makes. A visitor who asks too soon sees "busy" with the seconds to wait, and a wallet with more accounts is refused with the line to run `movers follow` instead.

In demo mode only the recorded wallet works (`wallet` in the manifest):

```sh
WALLET=$(node -p "JSON.parse(fs.readFileSync('packages/core/fixtures/manifest.json', 'utf8')).wallet")
npm run movers -- follow "$WALLET"
```

### MCP server

`movers mcp` gives the tools of the agent to an MCP client over stdio. It uses the same code as the command line. Each result has structured content (typed, with an output schema, holding every figure with its source) and a text. The text of `explain_token`, `get_note`, `who_knew`, `repeat_early_buyers` and `early_buyers_active` is the layout of the terminal: the finding first, a short table where there is one, numbered sources, the CoinGecko line. `markdown: true` on the tools that take it gives the Markdown with a link on every figure instead.

| Tool | Input | Result |
| --- | --- | --- |
| `detect_moves` | none | The moves not reported yet. It does not mark them as seen. |
| `explain_token` | `token`: symbol or mint; `window` (optional): `1h`, `6h` or `24h`; `markdown` (optional) | A grounded note. The note is stored. |
| `get_evidence` | `token`; `window` (optional) | The numbered evidence (`e1`, `e2`, ...) with a source link on each. Nothing is stored. |
| `list_notes` | none | The stored notes, newest first. |
| `get_note` | `id`; `markdown` (optional) | One stored note. |
| `who_knew` | `query`: a news id, or a token symbol or mint | The Who knew notes: buyers before publication, each wallet and transaction linked, the price after, and the window the trade data covers. |
| `repeat_early_buyers` | `markdown` (optional) | The repeat early buyers, with the windows read. |
| `early_buyers_active` | `markdown` (optional) | The "Early buyers are active" notes, and how many wallets are watched. |

A failure returns one line and an error flag. It never returns a stack or a key.

Stdout carries the protocol only. Do not start the server with `npm run`, because npm prints a header on stdout. Start Node on the file, with the absolute path of the repository, after `npm ci`. The server does not read `.env`: give it the variables through the client (`-e KEY=value` or `env`), as the examples do.

```sh
claude mcp add angler-movers -e DEMO_MODE=true -- node /path/to/angler-movers/packages/cli/src/main.ts mcp
```

For Claude Desktop, add this to `claude_desktop_config.json` (Settings, Developer, Edit Config) and restart the app:

```json
{
  "mcpServers": {
    "angler-movers": {
      "command": "node",
      "args": ["/path/to/angler-movers/packages/cli/src/main.ts", "mcp"],
      "env": { "DEMO_MODE": "true" }
    }
  }
}
```

`DEMO_MODE=true` uses the recorded data. For live data, set `DEMO_MODE` to `false` and add the live variables to `env`. Then ask the client: "Who knew before the news about ETCHY?" (a symbol from the manifest), or "List the moves you detect."

### Telegram and Discord

A post is a card: the finding first (a Who knew note: the token and its label, then the verdict sentence; a move note: the token, the change and its period, and the cause label), three figures (Bought, Sold and Price after, or Change, Volume and Liquidity), the pages behind them, a link to the full note when `NOTE_BASE_URL` is set, and the CoinGecko attribution. Discord shows it as an embed with a colour (teal for buying or a rise, red for selling or a fall, grey otherwise) and three inline fields; Telegram posts the same order as one message. A card is about 600 characters. A note with no card (the early buyers notes) is posted as the full render. Set `WEB_CHANNEL_URL` to a public channel and the foot of every page links it.

Set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` for Telegram. Set `DISCORD_WEBHOOK_URL` for Discord. A channel is on when all its variables are set. The adapters call the Telegram Bot API and the Discord webhook with `fetch`.

`watch`, `whoknew watch` and `movers post` send to every channel that is on. A note with no card is posted as its full render, which has the same links as the Markdown note and ends with the CoinGecko attribution line. Discord gets an embed: the headline is the title (a link to the full note when `NOTE_BASE_URL` is set), the note with its source links is the description (4096 characters, 6000 for the whole embed), and the footer holds the CoinGecko attribution. Telegram gets a message of at most 4096 characters. A note that is longer than the limit first drops the link on each figure for one link per source. If it is still too long, the post is the headline, the sentences that must stand alone, the link to the full note when `NOTE_BASE_URL` is set, and the CoinGecko attribution line. For a Who knew note those sentences are the finding: the news line (title and time), the flow before publication of each pool that has data (buys, sells, wallets), each listed buyer (amount and explorer link), the price after, the coverage and the limits. To fit, a Who knew post drops first the baseline sentences, the horizon sentences and the card of a pool with no data in the window; then it shortens the links to one per source. A shortened post says so in its own text, and `movers post` prints what the post holds.

### Web view

`apps/web` is a Next.js app that reads the stored notes on the server, through `@angler-movers/core`. Each figure and each source is a link. The "Data behind the note" table lists every stored data point. The page foot shows the CoinGecko attribution. In demo mode, while the store is empty, it shows the notes built from the recorded data. The web view has no login. A Who knew note draws one chart: the USD bought and sold in each minute from 30 minutes before the news to 60 minutes after, with the pool price and the time of publication.

The field "Token or mint" in the header opens `/token/<mint>`: the Who knew events of the token and its current move, or, when there is no note, "No Who knew note for this token yet" and why, as `movers whoknew <mint>` says it: live mode reads CoinGecko and the Angler feed for the token and says what each holds ("no item in the Angler feed" only after the feed was read and held none; "the feed could not be read" when it failed); demo mode says it has not read the feed. The symbol and name are the ones CoinGecko gives for the mint. Any visitor can open the page with any mint, so the live reads are bounded: an answer is kept `WHOKNEW_TOKEN_ANSWER_TTL_SEC` for each mint, all mints together make at most `WHOKNEW_TOKEN_READS_PER_HOUR` reads an hour, and past that the page says "Not read yet". A mint opens its page, known or not. A symbol is looked up among the tokens the agent holds a note about, ignoring case: one token opens its page, two tokens that share the symbol are listed, and the page never picks one. The lists of notes and moves also have a filter field and, with a wallet previewed in the browser, the "Followed tokens" chip.

## Commands

```sh
npm run demo                                     # the Who knew note of the recorded event, in demo mode
npm run movers -- explain <symbol|mint>          # one note for one token
npm run movers -- watch [--once]                 # detect moves, write and post notes, grade
npm run movers -- notes                          # the stored notes, newest first
npm run movers -- post <note-id> --to telegram   # or discord
npm run movers -- whoknew <news-id|symbol|mint>  # the Who knew notes of a news item or a token
npm run movers -- whoknew buyers                 # repeat early buyers
npm run movers -- whoknew active                 # early buyers are active
npm run movers -- whoknew backfill               # Who knew notes for the news of the last 30 days
npm run movers -- whoknew watch                  # news arrival, trade buffer, Who knew notes
npm run movers -- follow <wallet>                # also watch the coins of a Solana wallet
npm run movers -- grade                          # grade the notes whose hour is over
npm run movers -- mcp                            # serve the tools over stdio
```

Notes are JSON files in `MOVERS_DATA_DIR` (Who knew notes in its `whoknew` subfolder). A relative path is read from the repository root. The web view reads the same folder. A failure prints one line and no stack.

## Language model

The move-note writer works with two providers. Set `LLM_PROVIDER`:

- `openai`: the OpenAI API, or any OpenAI-compatible server (`LLM_BASE_URL`). A strict JSON Schema response format constrains the reply.
- `anthropic`: the Anthropic API. A forced tool call constrains the reply.

Both need `LLM_API_KEY` and `LLM_MODEL`. When the provider fails, the error line quotes the first sentence of its error message (for example "The language model is not answering (HTTP 503): OAuth access token has expired."). It never prints the key or the base URL. It says "Run again later" only for HTTP 429 and for a 5xx with no message. The model gets the evidence list and writes a headline and sentences with placeholders (`{e3}`), never a figure. The grounding check rejects a note with any of these faults:

- a numeral outside a placeholder;
- an unknown evidence id;
- a figure that its sentence does not cite;
- a sentence with no source;
- a figure that the words before it call by the name of another kind of figure (a price called a volume, a percent called a market cap).

If a note fails, the agent retries once with the errors. If it fails again, the agent drops the note. The renderer fills in each stored value with its link. The Who knew notes, the silent section and the grades use fixed templates and rules: the model does not write them. Demo mode uses the recorded drafts in `packages/core/fixtures/llm`. [docs/architecture.md](docs/architecture.md) has the design and its limits.

## How CoinGecko API is used

Powered by [CoinGecko API](https://www.coingecko.com/en/api/). CoinGecko data is the core of this agent: the movers, the price action, the liquidity, the holders, the trades before the news and the grading candles. The client is in `packages/core/src/sources/coingecko`. Every response is validated with a Zod schema. The network is `solana`.

| Route | What it gives | Used for |
| --- | --- | --- |
| `/coins/markets` (the category in `COINGECKO_MARKETS_CATEGORY`, and the `stablecoins` category; 1h and 24h change) | Solana coins by market cap, with price change | The move detector: the category without stablecoins, largest change first |
| `/onchain/networks/solana/trending_pools` | Trending pools and their base tokens | A second trigger for the detector. The pools in scope for the trade buffer of the "Early buyers are active" notes. |
| `/onchain/networks/solana/tokens/{address}` | Price, 24-hour volume, market cap (or fully diluted value) | Figures in a note. Followed wallets and tokens. |
| `/onchain/simple/networks/solana/token_price/{addresses}` (`COINGECKO_PRICE_BATCH` mints per call) | USD price of many mints | Wallet follow only, when a wallet holds more mints than `WALLET_MAX_MINTS`: it ranks the holdings by value. No figure in a note comes from it. |
| `/onchain/networks/solana/tokens/{address}/pools` | The pools of a token: liquidity, and `pool_created_at` | The liquidity figure. The "new pool" line of a silent move. The pool choice for the routes below: the most liquid pool of the token that traded in the window of the move (volume over zero) and holds at least `MOVE_MIN_VOLUME_SHARE` of the volume of the busiest pool, because a pool with reserve and no trades reports a price change of 0, and a pool with the most reserve and a few dollars of trades says nothing about the move. When no pool traded, the most liquid one. A move note names that pool and says why. |
| `/onchain/networks/solana/tokens/{address}/top_holders` | Share of the supply of the top holders (`COINGECKO_TOP_HOLDERS`; paid plan) | A holder figure. Without it, the note has none. |
| `/onchain/wallets/{address}/pnl?networks=solana` | Realized profit and loss of a repeat early buyer on Solana, and the number of tokens it traded (paid plan) | The CoinGecko line under a wallet of `/who-knew/buyers`. Without it, the wallet has no line. |
| `/onchain/networks/solana/tokens/{address}/top_traders` | The traders of a token ranked by realized profit: the line says when a repeat buyer is listed for a token of its events (paid plan) | "Top trader of X, number N in the list" in the same line. |
| `/onchain/networks/solana/tokens/{address}/info` | Token info | The fixture recorder only. No figure in a note comes from it. |
| `/onchain/networks/solana/pools/{pool}/ohlcv/hour` | Hour candles | The high and the low over the 6 and 24 hour windows of a move |
| `/onchain/networks/solana/pools/{pool}/ohlcv/minute` | Minute candles (`aggregate`, `before_timestamp`) | The high and the low over the 1 hour window of a move (5-minute candles). The price after the news in a Who knew note. The two prices of a grade. |
| `/onchain/networks/solana/pools/{pool}/trades/range` (`from`, `to` as UNIX seconds, `per_page` 300, `cursor`) | The trades of a pool between two times, newest first: side, USD value, wallet (`tx_from_address`), transaction, time. No limit on how long ago; a request spans 30 days at most. | The flow, the buyers and the baseline of Who knew notes. The buy and sell counts of a move note. |
| `/onchain/networks/solana/pools/{pool}/trades` | The latest trades (at most 300): side, USD value, wallet (`tx_from_address`), transaction, time | The rolling buffer of the "Early buyers are active" notes. |
| `/onchain/networks/solana/pools/{pool}/trades?trade_volume_in_usd_greater_than=` | Only the large trades. The same cap of 300 then reaches further back. | The large trades of a silent move. The buffer's second call. |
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
| Evidence of one new move: token, pools, top holders, hour candles, trades; plus large trades for a silent move | 5 or 6 for each move |
| Grading: one 5-minute-candle call for each due note, at most `GRADE_MAX_PER_RUN` (20) a run | one for each note an hour after it |

With no followed token and few moves, the total is about 300 calls an hour, and about 450 on a busy news hour at the cap with usual pools. The rate limit of 500 a minute is far away. The monthly credit is the limit to watch. Lower the pool count (`PRENEWS_MAX_POOLS`), raise `PRENEWS_POLL_INTERVAL_SEC`, or lower `WHOKNEW_MAX_PER_HOUR` to spend less.

### Attribution

The agent follows the [CoinGecko attribution guide](https://brand.coingecko.com/resources/attribution-guide). The guide allows one line for CoinGecko data and for GeckoTerminal onchain data. Every place that shows this data, an empty page of the Who knew views included, also shows "Powered by CoinGecko API", with a link to <https://www.coingecko.com/en/api/> (`COINGECKO_ATTRIBUTION_URL`):

- the end of each rendered note: terminal, MCP result, Telegram and Discord post;
- the foot of the web view;
- the output of `movers follow`.

Each source badge in a note names its provider (CoinGecko, Angler or Solana) and links to the page behind the figure: a CoinGecko page for coin data, a GeckoTerminal page for pool data.

## How Solana is used

Solana gives the facts that the price feed does not have. The agent reads them over JSON-RPC with `fetch`, validates each reply with a Zod schema, and needs no Solana library. The default node is the public mainnet node (`SOLANA_RPC_URL`). If the node limits a call, the error says so and tells you to set a keyed `SOLANA_RPC_URL`. The error never prints the URL, because the URL may hold a key.

| RPC method | Use |
| --- | --- |
| `getAccountInfo` (parsed) on the token mint | The total supply, the decimals, the mint authority and the freeze authority. A revoked authority shows as `revoked`. Each is a stored fact in the note. |
| `getTransaction` (parsed) on a buy of a listed buyer | Which wallet received the token. CoinGecko's `tx_from_address` is the transaction signer, and a routed or bot transaction credits another wallet. The agent takes the owner whose balance of the mint grew. The note calls a wallet a buyer only where the transaction shows it; else it says "signer". At most `WHOKNEW_RECEIVER_MAX_CALLS` (10) calls for one note, and the same bound for one pass of "Early buyers are active". |
| `getTokenAccountsByOwner` for the Token program and the Token-2022 program | The token accounts of a wallet, for `movers follow` and the web preview. |

- **Mints.** A Solana token is identified by its mint, never by its symbol. The Who knew mapping and the wallet follow both go from a mint to a CoinGecko coin, and a mint that CoinGecko does not know is never followed.
- **Wallet on the web.** The home page has a field for a wallet address and a "Connect wallet" button. The button uses the Wallet Standard (`@wallet-standard/app`) and is read only: it asks the browser's wallet for the address of an account, disconnects, and never asks for a signature or a transaction. The page then reads the public holdings of that address with `getTokenAccountsByOwner`, as it does for a pasted address, and shows the CoinGecko coins as chips. The list of followed mints stays in the browser (`localStorage`), and the moves and Who knew lists can show those tokens first or only. The server keeps nothing; `movers follow <address>` is what stores a list for the detector.
- **Record of a note on chain.** With `NOTE_COMMIT_SECRET_KEY` set, the agent writes one SPL Memo transaction (`sendTransaction`, `getLatestBlockhash`, `getSignatureStatuses`) for each note it writes. The memo is `angler-movers/whoknew/1:` and the SHA-256 of what the note says before the price after: the news item, the token, and for each pool its window, whether the data covers it, what was bought and sold, and the buyers with their wallets, amounts and transactions (`noteHash`; the price after and the text are left out because a later read of the price changes them). The transaction is built and signed in the agent with Node's Ed25519 and needs no Solana library; the key pays the 5000 lamport fee and is never logged, stored in a note or shown. At most `NOTE_COMMIT_MAX_PER_HOUR` memos an hour; the node and the explorer cluster come from `NOTE_COMMIT_RPC_URL` and `NOTE_COMMIT_CLUSTER`. The note page and the terminal show "Committed at ..., before the price result" with the explorer link, or "No record on chain" when the send failed or the limit was reached (the note is kept either way). `movers whoknew verify <id>` reads the memo from the chain (`getTransaction` of the stored signature), computes the hash again from the stored note and compares the two (and the hash the note stored); it refuses a note whose memo was never sent. A memo the cluster took but did not confirm in `NOTE_COMMIT_CONFIRM_WAIT_SEC` is stored as `unconfirmed` with its signature, and the page does not call it a record. The time shown is the block time when the cluster gives it. The key is read at the first send, so a bad key fails the commit of a note, never a page, and it must be a key pair (the public half is the one the seed gives). The hourly limit is counted by each process. A note written after its price result was known (the backfill) says so instead of "before". The key is not needed in demo mode, which sends nothing.
- **Explorer links.** Every mint, buyer wallet and transaction in a note links to an explorer (`SOLANA_EXPLORER_URL`, Solscan by default).
- **Wallet follow.** A user sets the tokens to follow with a Solana wallet address. The agent reads the public token accounts only. Following a wallet never asks for a signature and holds no key. The "Connect wallet" button of the web view only reads an address: nothing is signed or sent from it.
- The share of the supply that the top holders own comes from CoinGecko, not from RPC.

## Demo fixtures

Demo mode runs on one recorded set in `packages/core/fixtures`: CoinGecko responses, Angler news pages, Solana RPC facts, the note drafts, and the 5-minute candles that grade the notes. No coin is named in the code: `manifest.json` lists the tokens, and the loaders and the tests read it.

```sh
npm run record-fixtures              # a full new set (replaces the old one if the run ends well)
npm run record-fixtures -- --silent  # add the silent move to the set
npm run record-fixtures -- --whoknew # record the Who knew event
npm run record-fixtures -- --grades  # record the candles of each note's pool: two days before it (the features of the calls) to the end of its hour (the grade)
npm run record-fixtures -- --drafts  # write the note drafts again on the recorded evidence
```

The recorder picks the tokens from live data and never by hand. It needs `ANGLER_API_KEY` and, for the note drafts, `LLM_API_KEY` and `LLM_MODEL`. `--drafts` needs only the language model (`LLM_*`, and `COINGECKO_API_TIER=demo` so that the config loads without a key): it keeps every token and every recorded response and writes only the drafts. A full run replaces the set, so run `--silent`, `--whoknew` and `--grades` after it (`--grades` at least `GRADE_DELAY_SEC` plus `GRADE_SETTLE_SEC` after the notes). `RECORDER_*` in `.env.example` set the counts, the pauses and the retries. Without a CoinGecko key the recorder reads the onchain routes from the public GeckoTerminal API and skips the top holders; `manifest.json` says so in `onchainProvider`.

## Tests and CI

```sh
npm run lint
npm run typecheck
npm test
```

A test stays only if it can catch a regression that a user or a judge would see, or a wrong number. The layers:

- **Unit** (`npm test`): the grounding check, the move detector, the grader, the Who knew analysis and the repeat buyers, the schemas of external responses.
- **Contract** (`npm test`): `fixtures.contract.test.ts` parses every fixture file with the schema of its directory, so a fixture that drifts from the API fails.
- **Integration** (`npm test`): each `movers` command runs through `run()`, with fake CoinGecko, Angler, Solana, model, Telegram and Discord servers on a local port. No test uses the real network.
- **System** (`npm run test:system`): the built artifact from outside, in demo mode with no key: `next start`, each command as a new process, the MCP server over stdio, the Telegram and Discord adapters. Run `npm run build -w apps/web` first.
- **E2E** (`npm run test:e2e`): Chromium on the production build, on a desktop and a phone screen. It follows what a user does, visits every page and state, and runs axe on each page. Run `npm run build -w apps/web` and `npx playwright install chromium` first.
- **Live smoke** (`.github/workflows/live-smoke.yml`): every hour, a GitHub Action loads the live instance (`LIVE_BASE_URL`), checks the main page, one stored note, its data source link and the attribution, and opens an issue if a check fails.

GitHub Actions runs lint, typecheck, tests with coverage, the web build, the system job, the e2e job and gitleaks on every pull request (`.github/workflows/ci.yml`).

## Deploy

GitHub Actions builds the image on every push to `main` and pushes it to `ghcr.io/angler-network/angler-movers` (tags `main` and `sha-<commit>`). `compose.yaml` runs three services from that image on one data volume: `web`, `watch` (`movers watch`) and `whoknew` (`movers whoknew watch`). [docs/deploy.md](docs/deploy.md) has the variables, the volume, the memory, the call budget of the watchers and the security notes.

## What is new in this repository

The code in this repository was written from 8 December 2026 for the hackathon. These parts come from our existing Angler products:

- **News data.** It comes from the Angler API, our existing crypto and finance news product. This repository uses it as an external data source. It does not contain the news product.
- **Visual design.** The colors, the type and the components are adapted from our Angler News web app. Only what the web view uses remains.
  - `apps/web/app/globals.css`: the midnight (dark, default) and light theme tokens of Angler News (`--app-*` colors, the Sora type, the five-step type scale).
  - `apps/web/components/news-card.tsx`: the news card layout of Angler News (source line, time, headline link). It has none of the auth, backend or market parts.
  - `apps/web/components/change-badge.tsx` and `apps/web/components/token-avatar.tsx`: the up and down colors of Angler News, and its round ticker avatar.
- **Wallet logic.** `packages/core/src/wallet` reuses the rules of the wallet coin filter of Angler News. The rules are these:
  - Token amounts add up per mint over both token programs, and empty accounts are dropped.
  - A token is a coin only when its mint resolves to a coin, never by its symbol.
  - Stablecoins are left out, by the CoinGecko category of the coin.
  - A failed read is an error, never an empty wallet.

  The code is new. Angler's coin registry and Jupiter are not used.

- **Chart library.** `@angler-network/charts` 0.1.0, from npm (exact version), draws the flow chart of a Who knew note (`apps/web/components/flow-chart.tsx`). It is proprietary: all rights reserved by Angler Network, not MIT. It is a dependency, not part of this repository's license.

Everything else is new work: the move detector, the evidence collector, the note writer and its grounding check, the Who knew pipeline, the repeat early buyers and their watch, the self-grading, the CoinGecko, Angler and Solana clients, the recorded demo data, the CLI, the Telegram and Discord adapters, the MCP server and the web logic.

## License

MIT
