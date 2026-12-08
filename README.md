# Angler Movers

An AI agent that tells you why a Solana token moved, and shows its sources.

**Who knew?** When news about a Solana token comes out, Angler Movers reads the trades in the token's top pools from before the article was published. A Who knew note says when the news came out and links the article. It gives the buy and sell volume, the number of trades and wallets, and the largest buyers, each wallet and transaction linked to an explorer. It compares them with the pool's earlier flow and shows what the pool price did after the news. These are buyers before publication. The agent never says that anyone traded on inside information. Each note states the time window that its trade data covers, and what that data cannot show. The trades route returns only recent trades, so the agent keeps a rolling buffer of trades for the pools it follows. For a pool that is not in the buffer, a note uses one snapshot of what the route returns, and says how little it covers.

**Silent movers.** Some tokens move with no news. When the Angler feed has no item for a moving token in a set time window, the note gets a "Silent move" section. It says "no news in the Angler feed in" that window, and gives the number of Angler items it found. It never says that no news exists. If the Angler feed cannot be read, the move is not called silent. Then the section lists the onchain facts that the data shows, each with its source: a pool created shortly before the move, the large trades in the window of the move (count, value, buy and sell split, and the time range they cover), the share of the supply that the top holders own, and the current liquidity of the top pool. CoinGecko gives no liquidity history, so the section states the current reserve and no change. The section lists candidates and does not claim a cause. `SILENT_*` in `.env.example` set the window and the limits.

**Self-grading.** A note that has the data for it states what the agent expects the price to do next: a direction (up, down, flat) and a size band. A rule in code derives it from the evidence of the note, and the note stores the inputs of the rule. One hour later (`GRADE_DELAY_SEC`) the agent reads the minute candles of the same pool from CoinGecko and compares the price at the note with the price at the end of the hour. The web page `/grades` shows the running hit rate with the up or down calls apart from the flat ones and the rate of a rule that always says flat, the number of graded notes, the period it covers, and for each note the link to the note and to the price source. A pool has no candle in a minute with no trades. The agent never fills such a gap: a note with no usable candle is ungraded and is not counted.

When a token moves sharply, Angler Movers collects the price action, the liquidity, the onchain facts and the news about it. Then it writes a short note. Every number in the note links to the data behind it. Every claim links to the article behind it. The agent posts the note to Telegram or Discord. It also gives its tools to any MCP client.

Built for the [Long Tail hackathon](https://superteam.fun/earn/hackathon/long-tail) (CoinGecko API x Superteam), AI Agents track.

The note is grounded by design. The language model never writes a figure. It writes a placeholder, and the renderer fills in the stored value and its link. A check rejects any note with a number that has no source. [docs/architecture.md](docs/architecture.md) explains the design.

## What it looks like

A note in the web view. Each figure and each source is a link. The table lists the data behind the note.

![A note in the web view: every figure links to its source](docs/screenshots/web-note.png)

The same note in the terminal.

![The movers explain command in the terminal](docs/screenshots/cli.png)

The tools of the MCP server, listed and called by an MCP client.

![An MCP client lists the five tools and calls explain_token](docs/screenshots/mcp.png)

The track record page, in demo mode. It grades the recorded notes against the recorded candles.

![The track record page: hit rate, method, and each graded note with its price source](docs/screenshots/web-grades.png)

In the terminal and MCP pictures, the links are shortened to fit the picture. The real output has the full URL on each figure.

A Who knew note in the web view: the article, then what the trades before it show. The recording is marked as not covering a complete window.

![A Who knew note in the web view](docs/screenshots/whoknew-note.png)

The list of Who knew notes.

![The list of Who knew notes in the web view](docs/screenshots/whoknew-list.png)

![Repeat early buyers in the web view (demo data: the recorded set has no repeat wallet)](docs/screenshots/whoknew-buyers.png)

## Quick start (demo mode)

Demo mode runs on recorded data in this repository. It needs no key, no account and no `.env` file. It prints `.env not found. Continuing without it.` on every command. This is normal.

You need Node.js 26 and npm. The `.nvmrc` file names the version, so `nvm use` selects it.

```sh
git clone https://github.com/Angler-Network/angler-movers.git
cd angler-movers
nvm use
npm ci
```

List the tokens that have recorded data. Then explain one of them.

```sh
ls packages/core/fixtures/coingecko/search
SYMBOL=$(ls packages/core/fixtures/coingecko/search | head -n 1 | cut -d. -f1)
npm run movers -- explain "$SYMBOL"
```

The command prints the note as Markdown, with a link on every figure. It also stores the note. Read the stored notes with `npm run movers -- notes`.

To see the note in the web view, build the app and start it. Then open <http://localhost:3000>.

```sh
npm run build -w apps/web
npm run start -w apps/web
```

Demo mode answers only for the recorded tokens. For any other token it prints `No fixture recorded for ...` and stops.

## Setup

### Requirements

- Node.js 26 or newer (see `.nvmrc`). The agent runs TypeScript files directly, so there is no build step except for the web app.
- npm, which comes with Node.js.

### Environment

Copy `.env.example` to `.env`. The file has every variable with its default, and a comment for each one. A blank value counts as unset. `.env` is ignored by git. Never put a real key in `.env.example`.

```sh
cp .env.example .env
```

`DEMO_MODE=true` is the default. These variables are for live mode (`DEMO_MODE=false`):

| Variable | Needed | Use |
| --- | --- | --- |
| `COINGECKO_API_KEY` | Yes | CoinGecko API key. Set `COINGECKO_API_TIER` to `pro` (paid plan) or `demo` (free key). |
| `LLM_API_KEY`, `LLM_MODEL` | Yes | The language model that writes the notes. See [Language model](#language-model). |
| `ANGLER_API_KEY` | No | Angler news. Without it, live notes carry no news. They never mix live prices with recorded news. |
| `SOLANA_RPC_URL` | No | A Solana RPC node. The default is the public node. |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | No | Post notes to a Telegram chat. |
| `DISCORD_WEBHOOK_URL` | No | Post notes to a Discord channel. |
| `MOVE_THRESHOLD_PCT`, `WATCH_INTERVAL_SEC`, `FOLLOWED_TOKENS` | No | The move detector. |

If a required variable is missing, the command stops and names the variable. It never prints the value of a key.

### Check the install

```sh
npm run lint
npm run typecheck
npm test
```

## Commands

```sh
npm run movers -- explain <symbol|mint>          # one note for one token
npm run movers -- watch [--once]                 # detect moves, write and post notes
npm run movers -- whoknew <news-id|symbol|mint>  # what traded before a news item, from its Who knew note
npm run movers -- whoknew buyers                 # wallets among the largest buyers before more than one news item
npm run movers -- whoknew active                 # watched wallets buying a token with no news in the Angler feed
npm run movers -- whoknew watch                  # as news arrives, write a Who knew note for each Solana token it names
npm run movers -- follow <wallet>                # also watch the coins of a Solana wallet
npm run movers -- notes                          # the stored notes, newest first
npm run movers -- grade                          # grade the notes whose hour is over
npm run movers -- post <note-id> --to telegram   # or discord
npm run movers -- mcp                            # serve the tools over stdio
```

`explain` finds the coin through the CoinGecko search and the coin page. It builds the move from the largest current change of the token. It collects the evidence, writes the note, stores the note and prints it. A failure prints one line and no stack.

`watch` checks for moves every `WATCH_INTERVAL_SEC` seconds. Use `--once` for one pass. For each new move it stores a note. It posts the note to each channel that is set up in `.env`. In demo mode, `watch` skips a detected move that has no recorded data.

`grade` grades each stored note that has an expectation, no grade yet, and an hour that is over (`GRADE_DELAY_SEC` plus `GRADE_SETTLE_SEC`). It stores the grades in `MOVERS_DATA_DIR/grades`. `watch` runs the same step after every pass, and a failed grading never stops the watch. In demo mode, with no stored note, it grades the recorded notes.

`post` sends a stored note to one channel. The channel must be set up in `.env`.

`whoknew <news-id|symbol|mint>` prints the Who knew notes of a news id (digits) or of a token. In demo mode it answers for the one recorded news event (see `manifest.json`, key `whoknew`), from the recorded trades. In live mode it prints a stored note; for a news id without a note it reads the item from Angler, analyses the token's pools now and stores the note. A note made later reaches less far back, and says so.

`whoknew buyers` lists the repeat early buyers: the wallets that were among the largest buyers before the publication of more than one news item. The list is computed from the stored Who knew notes that pass the grounding check, each time (in demo mode, the recorded note), so it keeps no state of its own. A wallet is ranked by the number of distinct news items, not of events. Each event shows the USD bought (the sum of the figures of the pools of the token that list the wallet, linked to their source; "large trades only" and a lower bound when a pool is described by its large trades), its largest single transaction with its USD (linked to the explorer), the window and whether the trade data holds the whole window. The view lists the windows of the newest `WHOKNEW_REPEAT_MAX_WINDOWS` notes and says how many more were read. It says what it does not show: who owns a wallet or why it bought. The recorded demo set holds one event, so the demo list says that no wallet repeats.

`whoknew active` lists the notes "Early buyers are active": a wallet of the repeat early buyers list buys a token in a pool that the agent buffers, and the Angler feed holds no item for that token in `EARLY_ACTIVE_NEWS_WINDOW_SEC`. `movers whoknew watch` runs the check after each trade poll, reads the feed at most `EARLY_ACTIVE_MAX_PER_HOUR` times an hour (on top of `WHOKNEW_MAX_PER_HOUR` for the Who knew analyses; a read that fails does not use a slot), and posts a note to the enabled channels. A purchase is reported once, and a token gets at most one note per `EARLY_ACTIVE_TOKEN_COOLDOWN_SEC`: purchases made meanwhile that are still inside the look-back window go into the next note. Only buys of at least `EARLY_ACTIVE_MIN_BUY_USD` are read, and the note's figures count those buys; the note says so. A note gives the purchases (USD, transaction, time), the earlier events of the wallet (the news item, its Who knew note), the Angler check ("the Angler feed returned 0 items for this token in the window"), the range the trade buffer covers and whether it reaches the start of the look-back window. It says what it does not show: Coingecko has no wallet stream, so only buffered pools are read, and the data does not show who owns a wallet or why it traded. The recorded demo set holds no wallet that repeats, so the demo page says that no wallet is watched; it shows no made-up purchase.

`whoknew watch` runs the news arrival and, in live mode, the trade poller for the pools in scope (followed tokens, then trending pools; see `PRENEWS_*`). For each news event it reads the token's pools at once, waits `WHOKNEW_ANALYSIS_DELAY_SEC` after the publication so that the price after it has candles, then stores the note, prints one line and posts the note to each channel that is set up. Demo mode replays the recorded news and writes the note of the recorded event.

Notes are JSON files in `MOVERS_DATA_DIR`. Who knew notes are in its `whoknew` subfolder. A relative path is read from the repository root. The web view reads the same folder.

### Follow a wallet

`movers follow <wallet address>` reads the public token accounts of a Solana wallet. It needs the address only. It signs nothing. [How Solana is used](#how-solana-is-used) has the details.

- It keeps the `WALLET_MAX_MINTS` largest holdings. It compares base-unit amounts. Amounts with different decimals are not comparable, so this limit only stops spam tokens from pushing out real holdings.
- It resolves each mint to a CoinGecko coin. A mint that is not a CoinGecko coin is counted and never followed.
- It leaves out stablecoins. The CoinGecko category of the coin decides this, one coin at a time.
- If CoinGecko rate limits (429) one mint, the command counts that mint and skips it. It still resolves the rest of the wallet.
- It stores the result in `followed-wallets.json` in `MOVERS_DATA_DIR`. `watch` reads this file on every pass. It watches these tokens like the ones in `FOLLOWED_TOKENS`.
- If you follow the same wallet again, the new result replaces the stored one.

The "Follow a wallet" field in the web view is a preview. It shows what `movers follow` would follow. It stores nothing, because any visitor can open the page. It uses the lower `WALLET_PREVIEW_MAX_MINTS` limit. It keeps the answer for each address for `COINGECKO_CACHE_TTL_SEC` seconds.

In demo mode, only the recorded wallet works. Its address is the `wallet` in `packages/core/fixtures/manifest.json` and the file name in `packages/core/fixtures/solana/wallets`. The recorder finds it from data: it is the fee payer of a recent swap in the trades of a demo token, and it must hold that token. It is a public wallet. Its token accounts are read from the public Solana RPC at record time. A mint with no recorded CoinGecko page shows as not followed.

```sh
WALLET=$(ls packages/core/fixtures/solana/wallets | head -n 1 | cut -d. -f1)
npm run movers -- follow "$WALLET"
```

### Telegram and Discord

Set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` for Telegram. Set `DISCORD_WEBHOOK_URL` for Discord. A channel is on when all its variables are set. The adapters call the Telegram Bot API and the Discord webhook with `fetch`. They need no extra library.

Each posted note has the same links as the terminal note. Each note that shows CoinGecko data ends with the attribution line.

### MCP server

`movers mcp` gives the tools of the agent to an MCP client over stdio. It uses the same pipeline as the command line. A note from a tool is the same grounded note, with a link on every figure. Each result has structured content (typed, with an output schema) and the Markdown render.

| Tool | Input | Result |
| --- | --- | --- |
| `detect_moves` | none | The moves not reported yet. It does not mark them as seen. |
| `explain_token` | `token`: a symbol or a mint | A grounded note. The note is stored. |
| `get_evidence` | `token` | The numbered evidence (`e1`, `e2`, ...) with a source link on each. Nothing is stored. |
| `list_notes` | none | The stored notes, newest first. |
| `get_note` | `id` | One stored note. |
| `repeat_early_buyers` | none | The wallets that were among the largest buyers before the publication of more than one news item, from the stored Who knew notes, with the windows read. |
| `who_knew` | `query`: a news id (digits), or a token symbol or mint | The Who knew notes of that news or token: buyers before publication, each wallet and transaction linked to an explorer, the price after, and the window the trade data covers. |

A failure returns one line and an error flag. It never returns a stack or a key.

Stdout carries the protocol only. Do not start the server with `npm run`, because npm prints a header on stdout. Start Node on the file. Use the absolute path of this repository, and run `npm ci` there once.

Claude Code:

```sh
claude mcp add angler-movers -e DEMO_MODE=true -- node /path/to/angler-movers/packages/cli/src/main.ts mcp
```

Claude Desktop: add this to `claude_desktop_config.json` (Settings, Developer, Edit Config). Then restart the app.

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

`DEMO_MODE=true` uses the recorded data and needs no key. For live data, set `DEMO_MODE` to `false`. Add the variables from the table above to `env`, or to the `claude mcp add` command with `-e KEY=value`.

Then ask the client, for example: "Why did this token move?" Use a symbol from the recorded set. Or ask: "List the moves you detect."

### Web view

`apps/web` is a Next.js app. It lists the notes. It shows each note with every figure and every source as a link. The page `/who-knew/buyers` lists the repeat early buyers. The page `/who-knew` lists the Who knew notes, and `/who-knew/<id>` shows one: the article, what the trades before it show, and the data behind it. It reads the notes on the server, through `@angler-movers/core`. In demo mode, while the store is empty, it shows the notes built from the recorded data.

`apps/web` is a Next.js app. It lists the notes, and the page `/grades` shows the track record. It shows each note with every figure and every source as a link. It reads the notes on the server, through `@angler-movers/core`. In demo mode, while the store is empty, it shows the notes built from the recorded data.

```sh
npm run build -w apps/web
npm run start -w apps/web   # http://localhost:3000
```

The web view reads the `.env` file in the repository root, like the CLI. The page foot shows the CoinGecko attribution when a figure or a source on the page comes from CoinGecko.

### Docker

The repository has a `Dockerfile` and a `compose.yaml` that run the web view and the watcher. GitHub Actions builds the image on every push to `main` and publishes it as `ghcr.io/angler-network/angler-movers:main`; `compose.yaml` pulls that image. [docs/deploy.md](docs/deploy.md) explains how to use them.

## Demo fixtures

Demo mode runs on one recorded set in `packages/core/fixtures`. No coin is named in the code: `fixtures/manifest.json` lists the tokens of the set (symbol, mint, CoinGecko id), and the loaders and tests read it.

To record a fresh set:

```sh
npm run record-fixtures
```

The command reads the keys from `.env` and needs `ANGLER_API_KEY`. `LLM_API_KEY`, `LLM_MODEL` (and `LLM_BASE_URL` for a server that is not OpenAI) are also needed to record the note drafts. It does these steps:

1. It runs the move detector on the live CoinGecko markets and trending pools.
2. It tries at most `RECORDER_MAX_MOVES` of the largest moves and reads their Angler news once. It records `RECORDER_TOKEN_COUNT` tokens in this order: coins (a CoinGecko coin id) with news, the narrowest news window first (`RECORDER_NEWS_LOOKBACK_HOURS`, widened step by step up to `RECORDER_NEWS_LOOKBACK_STEPS` times); then coins with no news, whose notes have no news item; last, tokens with news but no coin id. A move also needs a symbol that can name a news fixture and a draft that passes the grounding check. If Angler refuses the key (HTTP 401 or 403) the run stops.
3. For each of them it records the CoinGecko responses (token, info, pools, candles, trades, the symbol search, the coin page when there is one, and the top holders when a key is set), the Angler news page, the Solana RPC facts and the note draft. The evidence of each note is built from the files it just wrote. At the end it records the token accounts of one wallet found from a recorded swap.
4. It replaces the whole `fixtures` directory with the new set. If a step fails before the end, the old set stays.

To add the silent move to the committed set and keep its other tokens, run `npm run record-fixtures -- --silent`. It copies the set, runs the detector on live data, and records the first move (largest first) that has a CoinGecko coin id and no Angler item in the silent window (`SILENT_NEWS_WINDOW_SEC`). The move is not picked by hand. It also records the trades above `PRENEWS_LARGE_TRADE_USD` of the main pool, and marks the token with `"silent": true` in `manifest.json`. A full run records the large trades for every token it records.

The Who knew demo event is recorded separately and is added to the committed set:

```sh
npm run record-fixtures -- --whoknew
```

It needs `ANGLER_API_KEY` and a CoinGecko key. It reads the news about the coins of the CoinGecko Solana category (`COINGECKO_MARKETS_PER_PAGE`, 250 for this command) and the whole Angler feed, for the last `RECORDER_WHOKNEW_LOOKBACK_HOURS` hours, then for twice that, up to `RECORDER_WHOKNEW_LOOKBACK_STEPS` times and never past the 24 hours the trades route reaches. An item counts only when the arrival's rules map it to a Solana token: the coin name Angler gives, and the token must be the subject of the news (its name or symbol is a whole word in the title or the summary, `WHOKNEW_SUBJECT_FIELDS`). For each such event it reads the pools' trades, large trades (above `RECORDER_WHOKNEW_LARGE_TRADE_USD`, 100 by default: a lower value reaches further back on a busy pool; `manifest.json` keeps it) and candles live, once, and ranks the events by the USD bought before the publication in all pools, then by buyer wallets. An event needs `RECORDER_WHOKNEW_MIN_BUY_USD` and a price after. The best of the first step that has one is kept. The trades are recorded as the route returned them, wallets included, at the recording time stored in `manifest.json`. Demo mode never counts them as a complete window. No token is named in the code. A full `record-fixtures` run replaces the set, so run `--whoknew` after it.

To record the candles that grade the notes of the committed set, run `npm run record-fixtures -- --grades` at least `GRADE_DELAY_SEC` plus `GRADE_SETTLE_SEC` after the notes were recorded. For each recorded note whose hour is over, it records the minute candles of the pool that the note read, around that hour. It stamps the token in `manifest.json` with `gradesRecordedAt`. It leaves a note whose hour is not over for a later run, and it does not read again a token that has its candles. No token is picked by hand.

`RECORDER_*` in `.env.example` set the number of tokens and the pauses between requests. With `COINGECKO_API_KEY` set, every route comes from CoinGecko, and the top-holders route (paid plan) is recorded. Without a key the recorder uses the public CoinGecko API, which refuses the onchain routes; it then reads those routes from the public GeckoTerminal API, which serves the same data in the same shape, skips the top holders, and `manifest.json` says so in `onchainProvider`. The recorder keeps the call count small: one request per route, one at a time (Angler and CoinGecko share the pause), and a retry only after an HTTP 429 (`RECORDER_MAX_RETRIES`, one by default).

## Language model

The note writer works with two providers. Set `LLM_PROVIDER` in `.env`:

- `openai`: the OpenAI API, or any OpenAI-compatible server. Set `LLM_BASE_URL` for a server other than OpenAI. A strict JSON Schema response format constrains the reply.
- `anthropic`: the Anthropic API. A forced tool call constrains the reply. Its input is the note.

Both need `LLM_API_KEY` and `LLM_MODEL`. Both return the same structured note. The agent validates the note and runs the grounding check. The check rejects a note with any of these faults:

- a numeral outside a placeholder;
- an unknown evidence id;
- a figure that its sentence does not cite;
- a sentence with no source.

If a note fails, the agent retries once with the errors. If it fails again, the agent drops the note.

Demo mode needs no key. It uses the recorded drafts in `packages/core/fixtures/llm`.

## How CoinGecko API is used

Powered by [CoinGecko API](https://www.coingecko.com/en/api/). CoinGecko data is the core of this agent. It gives the movers, the price action, the liquidity and the holders. The client is in `packages/core/src/sources/coingecko`. Every response is validated with a Zod schema.

| Route | Use | Shown as |
| --- | --- | --- |
| `/coins/markets` (category from `COINGECKO_MARKETS_CATEGORY`, and the `stablecoins` category, 1h and 24h change) | Solana movers: the category without stablecoins, largest change first | The move that a note explains, and its change |
| `/onchain/networks/solana/trending_pools` | Trending pools and their base tokens. A second trigger for the move detector. | The move that a note explains |
| `/onchain/networks/solana/tokens/{address}` | Price, 24-hour volume, and market cap (fully diluted value if there is no market cap). For `movers follow`, it also maps a held mint to its CoinGecko coin. | Figures in the note. The coins that `follow` watches. |
| `/onchain/networks/solana/tokens/{address}/pools` | The liquidity of the top pool, and `pool_created_at` of each pool (a new pool is a candidate cause of a silent move). It also picks the pool for the routes below. | A liquidity figure in the note. The "new pool" line of a silent move. |
| `/onchain/networks/solana/tokens/{address}/top_holders` (`holders` from `COINGECKO_TOP_HOLDERS`) | Share of the supply that the top holders own. It needs a paid plan (Analyst or above). Without it, the note has no holder figure. | A holder figure in the note |
| `/onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}` | Price action: the high and the low over the window | Figures in the note |
| `/onchain/networks/solana/pools/{pool}/trades` | The latest trades: how many are buys and how many are sells. For Who knew, also the wallet (`tx_from_address`) and the amount of each trade, and a second call with `trade_volume_in_usd_greater_than` that reaches further back. A rolling buffer joins the calls. | Figures in the note. The buy and sell volume, the wallets and the largest buyers of a Who knew note. |

| `/onchain/networks/solana/pools/{pool}/ohlcv/minute?aggregate=5&before_timestamp=` | Self-grading: the candles around the hour after a note, from which the price at the note and the price one hour later are read. A gap in the candles is never filled. | The track record page, and the grade of a note |
| `/onchain/networks/solana/pools/{pool}/trades` | The latest trades: how many are buys and how many are sells | Figures in the note |
| `/onchain/networks/solana/pools/{pool}/trades?trade_volume_in_usd_greater_than=` | Only the large trades, which reach further back than the plain route: count, value, buy and sell split, and time range, for a silent move | The "large trades" line of a silent move |
| `/onchain/networks/solana/pools/{pool}/ohlcv/minute` | The candles after a publication | The price after the news in a Who knew note |
| `/coins/{id}` | Links and contract addresses. The categories of a held coin, to leave out stablecoins. | The link on a figure. The result of `follow`. |
| `/search` | Symbol to coin id, for `movers explain <symbol>` | The token that a note explains |

The client also has `/onchain/networks/solana/tokens/{address}/info`. Only the fixture recorder calls it. No figure in a note comes from it.

`/coins/top_gainers_losers` is not used. It has no filter for one chain, so it cannot give Solana movers only.

Each result keeps the route that gave it and a public page (CoinGecko or GeckoTerminal). A figure in a note links to that page, so a reader can check it. The key never appears in a link.

Live responses stay in memory for `COINGECKO_CACHE_TTL_SEC` seconds at most. The ceiling is 300. With `DEMO_MODE=true`, the same client reads the responses recorded in `packages/core/fixtures/coingecko`.

### Attribution

The agent follows the [CoinGecko attribution guide](https://brand.coingecko.com/resources/attribution-guide). The guide allows one line for CoinGecko data and for GeckoTerminal onchain data. Every place that shows this data also shows the text "Powered by CoinGecko API", with a link to <https://www.coingecko.com/en/api/>. The variable `COINGECKO_ATTRIBUTION_URL` sets the link.

- The end of each rendered note: terminal, MCP result, Telegram and Discord post.
- The foot of the web view.
- The output of `movers follow`.

Each source badge in a note names its provider (CoinGecko, Angler or Solana). It links to the page behind the figure: a CoinGecko page for coin data, a GeckoTerminal page for pool data. `COINGECKO_SITE_URL` and `GECKOTERMINAL_SITE_URL` set those page links.

## How Solana is used

Solana gives the facts that the price feed does not have. The agent reads them over JSON-RPC with `fetch`. It validates each reply with a Zod schema. It needs no Solana library.

The default node is the public mainnet node (`SOLANA_RPC_URL`). If the node limits a call (HTTP 429 or a rate-limit code), the error says so and tells you to set a keyed `SOLANA_RPC_URL`. The error never prints the URL, because the URL may hold a key.

| RPC method | Use |
| --- | --- |
| `getAccountInfo` (parsed) on the token mint | The total supply, the decimals, the mint authority and the freeze authority of the token. A revoked authority shows as `revoked`. Each is a stored fact with a link to the token page in an explorer (`SOLANA_EXPLORER_URL`). |
| `getTokenAccountsByOwner` for the Token program and the Token-2022 program | The token accounts of a wallet, for `movers follow` and the web preview. |

The share of the supply that the top holders own comes from CoinGecko, not from RPC.

### Wallet follow

A user sets the tokens to follow with a Solana wallet address. The agent reads the public token accounts of that wallet. It adds up the amount of each mint over both token programs and drops empty accounts. A token is a coin only when CoinGecko resolves its mint to a coin. The agent then watches those coins for moves. See [Follow a wallet](#follow-a-wallet).

The agent never asks for a signature. It never holds a key. It reads public data only.

## What is new in this repository

The code in this repository was written from 8 December 2026 for the hackathon. These parts come from our existing Angler products:

- **News data.** It comes from the Angler API, our existing crypto and finance news product. This repository uses it as an external data source. It does not contain the news product.
- **Visual design.** The colors, the type, the components and the chart style are adapted from our Angler News and Angler Terminal web apps.
  - `apps/web/app/globals.css`: the light theme tokens of Angler News (`--app-*` colors, the Sora type, the framed shell). Only the tokens that the web view uses remain.
  - `apps/web/components/news-card.tsx`: the news card layout of Angler News (source line, time, headline link). It has none of the auth, backend or market parts.
  - `apps/web/components/change-badge.tsx` and `apps/web/components/token-avatar.tsx`: the up and down colors of Angler News, and its round ticker avatar (a circle with the first letters of the ticker, in a neutral color).
- **Wallet logic.** `packages/core/src/wallet` applies the rules of the wallet coin filter of Angler News (angler-news pull requests 108, 109 and 110). Token amounts add up per mint over both token programs, and empty accounts are dropped. A token is a coin only when its mint resolves to a coin, never by its symbol. Stablecoins are left out, by the CoinGecko category of the coin. A failed read is an error, never an empty wallet. The code is new. Angler's coin registry and Jupiter are not used. The mint lookup and the stablecoin mark come from CoinGecko data.

Everything else is new work: the move detector, the evidence collector, the note writer and its grounding check, the CoinGecko, Angler and Solana clients, the recorded demo data, the CLI, the Telegram and Discord adapters, the MCP server and the web logic.

## License

MIT
