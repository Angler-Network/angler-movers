# Angler Movers

**See what traded before the news about Solana tokens.**

An autonomous Solana research agent: it watches moves, investigates the onchain trades around them and checks its own calls against CoinGecko data. Every figure links to the data behind it. Powered by [CoinGecko API](https://www.coingecko.com/en/api/).

[Watch the agent work](https://movers.angler.network/run): one recorded run of the move agent, from the move it found or the token it was asked about to the grade of its note, step by step.

- **Live:** <https://movers.angler.network>
- **Video:** no video is published yet. The animation below shows the main flow. When `DEMO_VIDEO_URL` is set, the site footer links to the video. The script of the video, shot by shot, is in [docs/demo-script.md](docs/demo-script.md).
- **Quickstart (2 minutes):** Node.js 24 or later, no key:

  ```sh
  git clone https://github.com/Angler-Network/angler-movers.git && cd angler-movers && npm ci && npm run demo
  ```

- **Version:** this README describes the `main` branch. The [releases](https://github.com/Angler-Network/angler-movers/releases) tag each version, and [`/api/health`](https://movers.angler.network/api/health) on the live instance gives the commit it runs.

<img src="docs/demo/movers-demo.webp" width="600" alt="An animation of the live instance: the Moving now table on the home page, the Note button of a moving token, the note with a source link on each figure, then the Who knew list with the buying and selling before each news item">

The main flow on the live instance: a token moves, its note links every figure to its source, and the Who knew list shows what traded before each news item.

![The first screen of the home page of the live instance: the hero, the question field and the agent at work](docs/screenshots/home.png)

<img src="docs/screenshots/whoknew-note.png" width="600" alt="The top of a Who knew note about PUMP on the live instance: the verdict, the figures, the price around the publication and the flow chart">

A Who knew note: the verdict, the figures it rests on, the flow in each minute around the news and the buyers before publication. Each figure opens the transactions that add up to it. [All pictures](docs/screenshots.md).

What the agent covers:

- Watched all the time: the tokens that move (the live status line shows how many, checked every 5 minutes) and the trades of their top pools and of the trending pools, kept for the news.
- On demand: any other Solana token with a CoinGecko pool. Ask for it by symbol or mint, and the agent reads it then.

Three example notes on the live instance:

- [Who knew? PUMP: unusual buying before the news](https://movers.angler.network/who-knew/1181117-pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn). Written by fixed rules from the trades, with no model.
- [Who knew? MET: unusual buying before the news](https://movers.angler.network/who-knew/897131-METvsvVRapdj9cFLzq4Tr43xK4tAjQfwX76z3n6mWQL). Written by fixed rules from the trades, with no model.
- [Move note: ORDILINK +69.17% in 1h](https://movers.angler.network/notes/c67ce6a3-54c2-4243-bbe8-16a4456d4953). Written by a language model; every figure is checked against its stored source. [Its recorded run](https://movers.angler.network/run?note=c67ce6a3-54c2-4243-bbe8-16a4456d4953) ends with the grade one hour later: the price rose +49.56% in the graded hour.

The demo command prints the Who knew note of a recorded news item: the verdict, a table, the buyers and the numbered sources. `.nvmrc` pins Node.js 24, the version CI runs; the deploy image runs 26. When the output is piped, or with `--markdown`, it prints the Markdown note with a link on every figure. [Live instance](https://movers.angler.network) | [Run it](#run-the-demo) | [What to check](#what-to-check) | [What is new](#what-is-new-in-this-project) | [For agents](docs/agents.md)

## What to check

| Requirement | What the agent does | Where to check it |
| --- | --- | --- |
| An original question | Reads the trades of a token's pools before each news item, and states what was bought, by which wallets, and what the price did after | `npm run demo`; [Who knew?](#who-knew) |
| CoinGecko data | Pools, trades (including the trades range route), OHLCV, token info, top holders, gainers and losers, trending pools | [How CoinGecko API is used](#how-coingecko-api-is-used) |
| Solana | Reads the receiving wallet of each listed buyer from the transaction, and the mint and freeze authority | [How Solana is used](#how-solana-is-used) |
| Grounded figures | The model writes placeholders, never a digit; a check rejects a figure with no stored source | `packages/core/src/note/grounding.test.ts` |
| Honest results | Grades every call against candles. The direction call is not stated because it did not beat chance | The `/grades` page of the web view |
| One result across all notes | A line on `/` and `/who-knew` counts the notes by verdict, each count linking to the filtered list, and gives the median price after buying from one note's stored figure. The MCP tool `list_notes` returns it as `whoKnewResult` | `/who-knew`; [docs/agents.md](docs/agents.md) |
| Runs with no key | Demo mode replays recorded data in this repository | [Run the demo](#run-the-demo) |
| Survives a failing service | The home page names the paused part and keeps the data cards; `/api/health` reports each service | `/api/health` |
| Readable by agents | MCP tools with a verdict and a page on each result; read-only JSON routes with OpenAPI; `/llms.txt` | [docs/agents.md](docs/agents.md) |

## Who knew?

This is the headline feature. When news about a Solana token comes out, the agent reads the trades of the token's top pools before the article was published. It gives the buy and sell volume, the number of trades and wallets, and the largest buyers. It compares them with the earlier flow of the same pool. Each wallet and each transaction links to an explorer. The note also shows what the pool price did after the news.

The wording is fixed. The note names "buyers before publication" and "repeat early buyers". It never says that anyone traded on inside information. It does not show who owns a wallet or why it traded.

Coverage: the agent reads the window and the 15 minutes before it with the CoinGecko trades range route (`/onchain/networks/solana/pools/{pool}/trades/range`, absolute `from` and `to`, cursor paging). The route needs a paid plan (the Analyst plan or higher; the hackathon key is one). It works for news that is days old. Every note states the time window that its trades cover. A read that a busy pool cuts at `COINGECKO_TRADES_RANGE_MAX_PAGES` pages of 300 trades says so, and the note shows its figures as partial.

### Track record of wallets before news

Each wallet on the repeat early buyers page shows a count: in how many notes it was a top net buyer before the publication (N), and in how many of those the pool price rose in the hour after (K). The page says "bought before news 4 times, price followed 3 of 4". The rate K/N shows from three notes, and the list is ranked by it, with N as the tie-break. N is always shown. A note whose price after is not complete is not counted. A wallet that buys and sells a lot in the same windows, or before many tokens, reads as a likely market maker or bot. The cuts are the `WHOKNEW_TRACK_MAKER_QUANTILE` quantile of those two figures over all wallets read, never a list. Such a wallet is listed apart. The JSON is `GET /api/wallets/track-record` and `GET /api/wallets/{address}`.

Limits: the samples are small. The window is one hour and one pool, the lead pool of the note. A price that followed a purchase does not show that the wallet knew anything: it is a count of what the data holds, not a sign of what anyone knew.

[docs/features.md](docs/features.md) describes each part in detail: the watcher, the verdict, the repeat early buyers, the move notes, the self-grading and the wallet follow.

## Run the demo

Demo mode runs on data recorded in this repository. It needs no key and no account. You need Node.js 24 or later and npm. This prints the Who knew note of the recorded news item:

```sh
git clone https://github.com/Angler-Network/angler-movers.git && cd angler-movers && npm ci && npm run demo
```

Then start the web view and open <http://localhost:3000>:

```sh
npm run build -w apps/web
npm run start -w apps/web
```

`packages/core/fixtures/manifest.json` lists what is recorded: the token symbols, the news id of the Who knew event and the demo wallet. Other commands, with values from the manifest:

```sh
NEWS_ID=$(node -p "JSON.parse(fs.readFileSync('packages/core/fixtures/manifest.json', 'utf8')).whoknew.newsId")
SYMBOL=$(node -p "JSON.parse(fs.readFileSync('packages/core/fixtures/manifest.json', 'utf8')).tokens[0].symbol")

npm run movers -- whoknew "$NEWS_ID"   # the Who knew note of the recorded news item
npm run movers -- explain "$SYMBOL"    # a move note, with a link on every figure
npm run movers -- whoknew buyers       # repeat early buyers (the demo set has none)
```

Every `npm run movers -- <command>` prints `.env not found. Continuing without it.` on stderr in demo mode. This is normal. [docs/commands.md](docs/commands.md) lists every command and every page of the web view.

Built for the [Long Tail hackathon](https://superteam.fun/earn/hackathon/long-tail) (CoinGecko API x Superteam), AI Agents track.

## Setup for live data

Copy `.env.example` to `.env`. It has every variable with its default and a comment for each one. A blank value counts as unset. `.env` is ignored by git. Never put a real key in `.env.example`.

```sh
cp .env.example .env
```

Set `DEMO_MODE=false` and these variables:

| Variable | Needed | What changes |
| --- | --- | --- |
| `COINGECKO_API_KEY`, `COINGECKO_API_TIER` | Yes | Prices, pools, candles and trades come live from CoinGecko. The tier is `pro` (paid plan) or `demo` (free key). The top holders and the trades range routes need a paid plan. |
| `ANGLER_API_KEY` | For news | News comes from the Angler API. Without the key, live move notes carry no news, and `movers whoknew watch` stops with a configuration error. |
| `LLM_API_KEY`, `LLM_MODEL` | Only to write a move note (`explain`, `watch`, and the question field of the web view) | A language model writes the move notes. The Who knew notes never call it. `LLM_MAX_CONCURRENCY`, `LLM_STREAM`, `LLM_CONNECT_RETRIES` and `LLM_RETRY_BACKOFF_MS` set how model calls run: see [docs/commands.md](docs/commands.md). |
| `SOLANA_RPC_URL` | No | The default is the public Solana node. |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `DISCORD_WEBHOOK_URL` | No | Post notes to Telegram or Discord. |
| `TELEGRAM_ALERT_BOT_TOKEN` | No | The personal alerts bot: a person messages it a list of tokens and wallets and gets only the matching notes. |

If a required variable is missing, the command stops and names the variable. It never prints the value of a key. [docs/commands.md](docs/commands.md) has the full table of variables and the language model settings. [docs/deploy.md](docs/deploy.md) has the Docker deploy.

## How CoinGecko API is used

Powered by [CoinGecko API](https://www.coingecko.com/en/api/). CoinGecko data is the core of this agent: the movers, the price action, the liquidity, the holders, the trades before the news and the grading candles. The client is in `packages/core/src/sources/coingecko`. Every response is validated with a Zod schema. The network is `solana`.

| Route | Used for |
| --- | --- |
| `/onchain/networks/solana/pools/{pool}/trades/range` | The flow, the buyers and the baseline of every Who knew note. The trade counts of a move note. |
| `/onchain/networks/solana/pools/{pool}/ohlcv/minute` and `/hour` | The price after the news. The high and the low of a move. The two prices of a grade. |
| `/onchain/networks/solana/tokens/{address}/pools` | The pools of a token, their liquidity and age. The pool choice. |
| `/onchain/networks/solana/tokens/{address}` and `/top_holders` | Price, volume, market cap, and the share of the supply of the top holders. |
| `/onchain/wallets/{address}/pnl` and `/top_traders` | The CoinGecko line under a repeat early buyer: realized profit and loss for the whole wallet. |
| `/coins/markets` and `/onchain/networks/solana/trending_pools` | The move detector: Solana coins by change, and trending pools. |
| `/coins/{id}`, `/coins/categories` and `/search` | Map a news tag or a symbol to a Solana mint. The category change of a move. The symbol search of the web view. |
| `/onchain/simple/networks/solana/token_price/{addresses}` | The value of the holdings of a connected wallet, to rank the tokens to follow. No figure in a note comes from it. |
| `/onchain/networks/solana/tokens/{address}/info` | The fixture recorder only. |
| `/insights` | CoinGecko's own short items about a coin, labelled as such. |
| `/onchain/networks/solana/pools/{pool}/trades` | The rolling trade buffer of the "Early buyers are active" notes. |

Each result keeps the route that gave it and a public page (CoinGecko or GeckoTerminal). A figure in a note links to that page, so a reader can check it. The key never appears in a link. Live responses stay in memory for `COINGECKO_CACHE_TTL_SEC` seconds. Every place that shows this data also shows "Powered by CoinGecko API" with a link, as the [attribution guide](https://brand.coingecko.com/resources/attribution-guide) asks.

[docs/coingecko-calls.md](docs/coingecko-calls.md) has every route with what it gives, the cache, the call budget at the defaults, and where the attribution shows.

## How Solana is used

Solana gives the facts that the price feed does not have. The agent reads them over JSON-RPC with `fetch`, validates each reply with a Zod schema, and needs no Solana library. The default node is the public mainnet node (`SOLANA_RPC_URL`). The error of a limited call never prints the URL, because the URL may hold a key.

| RPC method | Use |
| --- | --- |
| `getAccountInfo` (parsed) on the token mint | The total supply, the decimals, the mint authority and the freeze authority. A revoked authority shows as `revoked`. |
| `getTransaction` (parsed) on a buy of a listed buyer | Which wallet received the token. CoinGecko's `tx_from_address` is the transaction signer, and a routed or bot transaction credits another wallet. The note calls a wallet a buyer only where the transaction shows it; else it says "signer". |
| `getMultipleAccounts` (no data) on the top 10 holder addresses | The owner program of the account at each address, to label each holder a pool, a program account, a burn address or a wallet, and to state the share of the top 10 without pools and program accounts. |
| `getTokenAccountsByOwner` for the Token program and the Token-2022 program | The token accounts of a wallet, for `movers follow` and the web preview. |

- **Mints.** A Solana token is identified by its mint, never by its symbol. A mint that CoinGecko does not know is never followed.
- **Wallet.** A user sets the tokens to follow with a Solana wallet address (`movers follow <wallet>`), or with the "Connect wallet" button of the web view. The button uses the Wallet Standard, is read only and never asks for a signature. The agent reads the public token accounts only and holds no key.
- **Record of a note on chain.** With `NOTE_COMMIT_SECRET_KEY` set, the agent writes one SPL Memo transaction with the SHA-256 of what the note says before the price after. `movers whoknew verify <id>` reads the memo from the chain and compares the two hashes. The key is never logged or shown, and demo mode sends nothing.
- **Explorer links.** Every mint, buyer wallet and transaction in a note links to an explorer (`SOLANA_EXPLORER_URL`, Solscan by default).

## Project structure

```
packages/core/src      the agent logic: everything the CLI, the MCP server and the web view call; index.ts is its one public barrel and data-model.ts holds the shapes of a move, its evidence and its note
  config/              env variables read once, validated, typed (the only reader of process.env)
  util/                shared helpers: time, address, amounts; files/ (file writes, fixtures reader, manifest), net/ (http, failure text, base URL)
  sources/             clients for CoinGecko, Angler and Solana, with a schema for every response; coingecko/ has routes/ (one builder for each group of routes), solana/ has tokens/, transactions/ and recording/
  detect/              finds sharp moves (gainers, losers, trending pools, followed tokens)
  evidence/            turns the data of one move into numbered evidence: collect/ (reads the sources), items/ (builds the items), news/ (news items); split/ and silent/ build two sections of it
  note/                the move note: llm/ (model clients), checks/ (range, zero, consistency and other checks), render/ (Markdown, Telegram, Discord); grounding.ts is the grounding check
  trades-before-news/  reads the trades before a publication time: analysis/ (the flow figures) and polling/ (the rolling trade buffer)
  arrival/             news arrival for Who knew: feed/ (realtime channel, poll, seen store), subject/ (the rule that links a news item to a coin)
  whoknew/             the Who knew note: watch/ (watcher and backfill), analysis/, repeat/ (repeat early buyers), view/ (view text, with the sentences of the note in sentences/), commit/ (record on chain)
  early-active/        notes for watched wallets that buy a token with no news: scan/ (finds the buys) and note/ (builds the note)
  one-hour-check/      the one-hour check of a note
  grade/               self-grading of the calls of a note: schema/ (stored shapes), calls/ (the three calls of a note), grading/ (the grader and its store), report/ (the record shown); model/ holds the models and their training code
  backtest/            the backtest: record/ (reads and stores the raw pools), table/ (rows, classes, split), replay/ (the scans a watcher would have made)
  wallet/              wallet follow
  alerts/              matching for the Telegram alerts bot
  note-pipeline/       one pipeline from a token to a stored note (Ask the agent)
  agent/, moving-now/, run-log/, status/, store/   JSON views, the Moving now list, the run log, service status, note files
  recorder/            records the demo fixtures: steps/ (what is recorded) and io/ (pacing, staging, transport)
  testing/             helpers for tests only
packages/core/fixtures recorded API responses for demo mode
packages/cli/src       the movers command: commands/, channels/ (Telegram, Discord, alerts bot), mcp/ (MCP server), testing/
apps/web               the Next.js app: app/ (pages and routes), components/ (layout, home, who-knew, grades, ui with badge, token and table, and note/ with header, text, figures, sources, share), src/ (helpers by feature: home, run, markets, notes, who-knew, follow, grades; lib/ has cache, format, api, styles and nav)
backtest/              the committed backtest table, models and results
e2e/, system/          browser tests and tests of the built app
docs/                  the guides listed below
```

## More

| Page | What it holds |
| --- | --- |
| [docs/screenshots.md](docs/screenshots.md) | Every picture of the live instance, with what each one shows |
| [docs/features.md](docs/features.md) | Move notes, moves with no matching Angler news, repeat early buyers, the Who knew watcher, self-grading, wallet follow, posts to Telegram and Discord, the web view |
| [docs/commands.md](docs/commands.md) | Every command, every page of the web view, every variable of live mode, the language model |
| [docs/mcp.md](docs/mcp.md) and [docs/agents.md](docs/agents.md) | The MCP server over stdio and over HTTP, the JSON routes, the tools and their cost |
| [docs/coingecko-calls.md](docs/coingecko-calls.md) | Every CoinGecko route, the cache, the call budget, the attribution |
| [docs/backtest.md](docs/backtest.md) | The backtest table, the three calls and their models, the held-out results, and how to record and train again |
| [docs/demo-script.md](docs/demo-script.md) | The script of the demo video, shot by shot |
| [docs/roadmap.md](docs/roadmap.md) | The plan by phase |
| [docs/operations.md](docs/operations.md) and [docs/deploy.md](docs/deploy.md) | Demo fixtures, the tests, CI, the deploy and its limits |
| [docs/architecture.md](docs/architecture.md) | The design and its limits |

## What is new in this project

The code in this repository was written from 8 December 2026 for the hackathon. These are the core pieces built for this project alone:

| Piece | What it does | Code |
| --- | --- | --- |
| Who knew pipeline | Reads the trades of a token's pools before each news item with the CoinGecko trades range route, compares them with the earlier flow and writes the note by fixed rules | `packages/core/src/whoknew`, `packages/core/src/trades-before-news` |
| Repeat early buyers | Lists the wallets that were among the largest buyers before more than one news item | `packages/core/src/whoknew/repeat/repeat.ts` |
| Move detector | Finds sharp moves in gainers, losers, trending pools and followed tokens | `packages/core/src/detect` |
| Evidence collector | Reads price, liquidity, pools, holders, news and Solana facts for a move, each as a stored figure with its source | `packages/core/src/evidence` |
| Note writer and grounding check | The language model writes placeholders, never a digit; a check rejects any figure with no stored source | `packages/core/src/note` |
| Self-grading and backtest | Grades every call one hour later against pool candles, beside held-out backtest results and simple baselines | `packages/core/src/grade`, `packages/core/src/backtest` |
| Data clients | CoinGecko, Angler and Solana RPC clients with schemas at the boundary, a call budget and a cache | `packages/core/src/sources` |
| Recorded demo data | Fixtures that run every feature with no key | `packages/core/fixtures` |
| CLI, adapters and MCP server | Commands, Telegram and Discord posts, MCP tools over stdio and HTTP | `packages/cli` |
| Web view | The pages, the JSON routes and the agent panel | `apps/web` |

Shared Angler parts. These parts come from our existing Angler products:

- **News data.** It comes from the Angler API, our existing crypto and finance news product. This repository uses it as an external data source. It does not contain the news product.
- **Visual design.** The colors, the type and the components are adapted from our Angler News web app: the midnight (dark) and light theme tokens, the Sora type and the five-step type scale (`apps/web/app/globals.css`), the up and down colors and the round ticker avatar.
- **Wallet logic.** `packages/core/src/wallet` reuses the rules of the wallet coin filter of Angler News: amounts add up per mint, a token is a coin only when its mint resolves to a coin, stablecoins are left out, and a failed read is an error. The code is new.
- **Chart library.** `@angler-network/charts` 0.1.0, from npm, draws the flow chart of a Who knew note. It is proprietary: all rights reserved by Angler Network, not MIT. It is a dependency, not part of this repository's license.

## License

MIT

## Part of Angler

Angler Movers is part of [Angler](https://www.angler.network). Website: [movers.angler.network](https://movers.angler.network). News by Angler: [news.angler.network](https://news.angler.network). Sister projects: [Angler Fills](https://fills.angler.network) and [Angler Pocket](https://pocket.angler.network). Data by [CoinGecko](https://www.coingecko.com/en/api).
