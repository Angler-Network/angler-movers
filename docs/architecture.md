# Architecture

Angler Movers finds a sharp move on a Solana token, collects the facts about it, and writes a short note in which every figure and every claim links to its source.

## Components

```
packages/core      library: config, data clients, detector, evidence, note writer, Who knew, store
packages/cli       the `movers` command, and thin adapters: MCP server (`mcp/`), Telegram and Discord (`channels/`)
apps/web           Next.js view of the stored notes, with every source clickable
```

The agent logic lives only in `packages/core`. The CLI, the MCP server, the bots and the web view call the same core functions and add no logic of their own.

Core modules (one job each):

| Module | Job |
| --- | --- |
| `config/config.ts` | Reads env once, validates it with Zod, returns a typed `Config`. It only merges what each domain owns: its env variables and its slice of the `Config` sit in that domain's `config.ts` (or `env.ts`), and `config/env.ts` joins the env variables into one schema. |
| `util/net/http.ts` | `fetchJson(url, schema)`: every external response is validated at the boundary. |
| `data-model.ts` | Shared types: `Move`, `Evidence`, `NoteDraft`, `Note`. |
| `sources/coingecko` | CoinGecko client: markets, trending pools, token, pools, OHLCV, trades and large trades, top holders, coin page, search; token info for the recorder only. Responses are cached in memory for `COINGECKO_CACHE_TTL_SEC`. |
| `sources/angler` | Angler news client: news by coin and time window. |
| `sources/solana` | Solana RPC reader: supply, mint and freeze authority, and the token accounts of a wallet. |
| `wallet` | Wallet follow: reads the token accounts of a wallet, resolves mints to CoinGecko coins, leaves out stablecoins, stores the followed tokens (`followed-wallets.json`). The web preview uses the same code with its own limits (token accounts read, CoinGecko calls, one preview at a time). |
| `util/files/fixtures.ts` | Demo mode: the same client interfaces, served from recorded responses in the repo. |
| `recorder` | Fixture recorder: picks the demo tokens from live data, records every source, replaces the fixture set. `npm run record-fixtures`. |
| `util/files/manifest.ts` | `fixtures/manifest.json`: when the set was recorded and which tokens it holds. Loaders and tests read it, so no coin is named in code. |
| `arrival` | News arrival ("Who knew?"): Angler realtime channel plus a short poll, tag to Solana mint through CoinGecko, one `NewsEvent` per mapped coin to a single handler, decided ids kept in the data dir. `movers whoknew watch` prints the events. |
| `detect` | Move detector: gainers and losers, trending pools, followed tokens, over a threshold. A move is listed with the change its note states: for a top pool younger than the window, the change from the open of its first candle (the detector reads those candles), else the pool's change for the window. The evidence header and the list show the same figure as the note. |
| `evidence` | Evidence collector: turns client data for one move into numbered `Evidence` items. The "top pool" of a move is the most liquid base-token pool that traded in the window of the move (volume over zero) with at least `MOVE_MIN_VOLUME_SHARE` of the volume of the busiest pool; the most liquid one when none traded. The note says so, and says when more liquid pools were skipped for their volume (evidence kind `pool`). A pool with reserve and no trades reports 0% and is not chosen. Who knew uses the same choice for its pools (the 24 hour volume). |
| `trades-before-news` | "Who knew?": measures the flow before a publication time against the flow before it, from the trades that one read of the range route returns, and turns it into evidence with explorer links. It also polls the trades of the pools in scope into a rolling buffer (`MOVERS_DATA_DIR/prenews-trades.json`), which only the `early` notes read. |
| `evidence/silent` | Moves with no matching Angler news: decides that a move has no item about the token in the Angler feed in a window (an item counts only if the token is its subject, by the rule of a Who knew item) (a feed that failed or was not read never counts as one), collects the candidate onchain causes the data shows (new pool, large trades; holders and liquidity come from the CoinGecko items), and builds the "No matching Angler news" section from the evidence with fixed wording. The model never sees these items and never writes the section. |
| `whoknew` | "Who knew?" note: reads the token's pools when an event arrives, reads the trades of the window and the baseline for each pool with the range route, builds the flow evidence and the price after (pool candles), and writes the note from templates, not from the model. Stored in `MOVERS_DATA_DIR/whoknew`. `WhoKnew` is the one service the CLI, the MCP tool and the web view call. |
| `grade` | Self-grading: `call` derives the three calls (size, risk, direction) of a note from `backtest/model.json` (`GRADE_MODEL_FILE`); the note stores the calls, their drivers and the edges of the labels. `grade` is a pure function that compares the price at the note with the price one delay later, read from the pool's minute candles. `run` grades the due notes and stores each grade (`MOVERS_DATA_DIR/grades`); `summary` computes the record of the earlier rule and `report` the rate, baselines and gain of each call; its `trackRecord` pairs the held-out and the live record of each published call, so the first view of the page never shows one alone. |
| `early-active` | "Early buyers are active": after each trade poll of `whoknew watch`, finds buys by a repeat early buyer in a buffered pool, checks that the Angler feed holds no item for the token, and builds a note from templates. Stored in `MOVERS_DATA_DIR/early-active`. |
| `note` | Note writer (LLM, in `llm/`), grounding check (`grounding.ts`) and other checks (`checks/`), renderer (`render/`: Markdown, Telegram, Discord). |
| `store` | Notes as JSON files in `MOVERS_DATA_DIR`, read by the web view. |
| `note-pipeline` | Resolves a symbol or mint to a `Move` and runs detect, evidence, note and store as one `Pipeline`. The CLI only parses arguments and prints. |

## Data flow

```
detect ──► Move ──► evidence ──► Evidence[] (e1..eN, each with a source URL)
                                     │
                                     ▼
                       LLM writes NoteDraft with {eN} placeholders
                                     │
                                     ▼
                grounding check ── fail ──► retry once, then drop the note
                                     │ pass
                                     ▼
                     store ──► render ──► CLI / Telegram / Discord / MCP / web
```

`movers watch` runs this loop every `WATCH_INTERVAL_SEC`. `movers explain <token>` runs it once for one token.

## News arrival

```
Angler `news.enriched` channel ─┐
                                ├─► processor ─► mint mapping ─► NewsEvent ─► one handler
`GET /v1/news` poll (fallback) ─┘      │
                                       └─ seen store (whoknew-seen.json)
```

- The realtime client is `centrifuge` 5.8.0. Each connect mints a new ticket (`POST /v1/ws/ticket`); the client reconnects with its own backoff. It subscribes to the enriched channel the ticket grants, because only that channel carries the coin tags. `coin.<SYMBOL>` channels need one subscription per known symbol, so they cannot cover an open set of tokens.
- The poll reads the last minutes of `/v1/news` and fills the gaps that a disconnect leaves. Both paths share one processor, so an item is never handled twice.
- A tag becomes an event only when CoinGecko search returns ranked coins with that symbol **and the name Angler gives for the coin**, the best ranked of them (a same-name copycat never wins) is **native to Solana** (`asset_platform_id` is `solana`), and its page lists the Solana mint. A symbol alone is not an identity: `BTC` is also a Solana copycat. A coin whose home chain is not Solana (AAVE, ENA, STRK) is skipped as `home chain is not Solana`: the news is about its home market, not its Solana pool. CoinGecko does not say whether a Solana mint is bridged or issued natively, so the reason never claims it; a coin of a stablecoin category (USDC) is skipped as `stablecoin`. Every skip is logged with its reason.
- An item flagged `late` is skipped. Its ingest time and flag come from `GET /v1/news/{id}`, because the realtime message has neither.
- A recorded news page keeps the entities and the summary Angler gave, so demo mode applies the same name and subject rules as the live arrival. A page recorded before that holds no entities: any single ranked native Solana coin with the symbol maps. Events from a fixture carry no ingest time.
- A coin must be the **subject** of the news: its Angler name (any case) or its symbol (as tagged) stands as a whole word in the title or in the first sentence of the summary (`WHOKNEW_SUBJECT_FIELDS`). An article that names five coins in passing is about none of them: a coin named only later in the summary is skipped and logged as `mentioned in passing`; a coin named nowhere is logged as `not the subject`. Angler's `entities` also decide (`arrival/subject/entities.ts`): the coin entity, found by symbol and name, must have the role `primary`, and no other entity (another type, or another coin) that shares the symbol or the name may be primary. A tag that fails is skipped with the reason, for example `META is Meta Platforms here`. Without entities or roles the text rule alone decides. Angler gives an English title for a post in another language (`translations.en.title`) and always an English summary. The words a note quotes from them are named so: "the English title Angler gives the post (the post is in Korean)", never "the title of the news", because a reader who opens the link finds the post's own words.

## Who knew note

```
NewsEvent ─► prepare (the token's pools)
                 │  wait WHOKNEW_ANALYSIS_DELAY_SEC after the publication
                 ▼
trades/range ─► finish: analyzeFlow per pool ─► keyed evidence ─► templates with {eN} ─► grounding check ─► store
```

- The agent writes the note with fixed sentence templates; the model is not called. Each figure is a placeholder of a stored evidence item, so the grounding check applies as for any note, and the wording rule ("buyers before publication", no accusation, the window and its limits) is in the templates, under test.
- The series that describes a pool is chosen among the series that hold at least one trade in the window (a series that covers the window but holds no trade there never wins over one that does): the one whose data holds the whole window, else the series of all trades, else the large trades. Every sentence and card names the series ("all trades" or "trades above the threshold only"), and the empty line of the large series says that only trades above the threshold are missing. A period the data does not cover and that holds no trade has no stored figure, so no zero stands for a time the agent never read. The card and the list badge say "No data for the window" (with the time the data starts) there, and "No trades in the window" only where the data covers the window; for the large trades series it says "No trades above the threshold in the window". A note compares with the baseline only when both windows are covered.
- An event is kept in `whoknew-pending.json` from its arrival to its note, with what was read at arrival, so a stop during the wait does not lose it. At most `WHOKNEW_MAX_PER_HOUR` analyses start in an hour.
- A pool's flow lists a wallet as a largest buyer only when it bought more than it sold in the window (`trades-before-news/analysis/analyze.ts`); a wallet that sold as much or more is in `boughtAndSold`, with both figures, and never reaches the repeat list. Each listed buyer carries what the same signer sold (`soldUsd`, `soldCount`), stored as evidence like every figure.
- `repeat.ts` and `repeat-events.ts` derive the repeat early buyers from the stored notes (`WhoKnew.repeatBuyers`): a wallet that is a largest buyer in the summaries of grounded notes of two or more news items (ranked by distinct news items), with each event's USD sum and its sources, largest transaction and its USD, window, coverage, and whether the figure is a lower bound (large trades only). Nothing is stored twice; `repeat-text.ts` holds the wording every view shares (what the list shows, its limits).
- The note carries a `summary` (per pool, the ids of the evidence items to show in tables) and a `brief` (the sentences a short post keeps: the news line, the flow before publication of each pool that has data, each listed buyer, the price after, the coverage and the limits; the baseline, the horizon and a pool with no data are left out).
- Demo mode analyses the one event in `manifest.json` (`whoknew`) on its recorded files. A recording never gets a coverage range, so no window counts as covered, and the clock of the analysis is the recording time.

## Grounding model

The track asks if the answers are grounded in data. The design makes a numeral without a source impossible to publish, instead of asking the model to be careful.

1. The evidence collector stores each fact as `Evidence`: an id (`e1`), a value, a unit, and a source (provider, a URL a reader can open, the API endpoint, the fetch time).
2. The LLM gets only the evidence list and the move. It returns a `NoteDraft`: a headline and sentences. It writes no figure itself: a figure is a placeholder `{e3}`. Each sentence lists the evidence ids it relies on.
3. The grounding check rejects the draft if any of these is true:
   - a numeral (any Unicode number character: digits, fractions, superscripts, Roman numerals) appears in the headline or a sentence outside a placeholder;
   - a placeholder or a cited id is not in the evidence list;
   - a sentence shows a placeholder that is not in its own evidence list, or cites no evidence.

   The writer then runs one more check on a model draft, `figure-kind.ts`: a figure whose words just before it name another kind of figure is rejected the same way (retry once, then drop). It proves that the sentence uses the figure for what it is: a price is not called a volume, a percent is not called a market cap. It reads the words before the figure, up to a pause, and stays silent when a word of the figure's own kind is there too. The three price kinds (price, change, high and low) share their words, and `supply` is also a holders word. The nouns of each evidence kind are one exhaustive table, so a new kind must name its words. It does not run on template sentences (Who knew, the silent section), which the code writes.
4. A note may also carry `sections`: sentences the agent builds from the evidence itself (the "No matching Angler news" section, and "News that only mentions the token", the count of the items Angler tags with the token that the subject rule leaves out of the move's news). They follow the same rules, and the renderer refuses a note whose section fails the check.
5. The renderer replaces each placeholder with the formatted value and a link to its source, and adds the CoinGecko attribution.

Limits of the "No matching Angler news" section: the Angler feed is queried by the token's symbol. The news of a move, and the test for that section, keep only the items the token is the subject of (`evidence/news/news-subject.ts` runs `arrival/subject/verdict.ts`, the rule of the Who knew arrival), so a different coin with the same symbol, a horoscope or a passing mention does not count. The early buyers detector (`early-active/`) applies the same rule to its "no news" check. A move never gets the section when an item passes the rule, even one about another coin of the same symbol: that false negative is safe, the agent never claims an empty feed it did not see. The feed is also read once for the longer of the move window and `SILENT_NEWS_WINDOW_SEC`, and the move's news items are cut back to the move window.

So every numeral in a published note is a stored value, and every sentence links to the data or the article behind it. The check is a unit-tested pure function.

Limits: the checks cannot catch a figure spelled in words ("twenty percent", "doubled") or a wrong direction word ("fell" next to a positive change), because that needs a reading of meaning. The figure-kind check is a small heuristic on the nouns before a figure, not a reading of the sentence: it misses a wrong name that comes after the figure ("{e1} in volume") and words that are verbs as well as nouns. The prompt forbids spelled-out figures and asks for each figure to be named by its own label, and the rendered figure keeps its sign and its link, so a reader sees a contradiction. The guarantee is "no numeral without a source, and no figure under the name of another kind", not "every claim is true".

## Self-grading

```
Note.evidence ──► expect (rule, thresholds from config) ──► Note.expectation {direction, band, inputs}
                                                                      │  one delay later
CoinGecko pool OHLCV minute ◄── grader ◄──────────────────────────────┘
        │
        └─► price at the note, price one delay later ──► Grade {hit or miss on direction and band, both candle times, source}
```

- The calls: size (`flat`, `small`, `large`), risk (`no_crash`, `crash`) and direction (`continued`, `reversed`, or unclear). The classes, the edges and the crash size are those of `docs/backtest.md`, so the held-out rate and the live rate measure the same thing. The crash is read from the lowest low of the candles that opened in the hour. A direction below the strong threshold is unclear and is not graded; size and risk always stand. A call whose inputs the evidence lacks is left out. The edges are stored with the expectation, so a later config change never re-grades a note. The calls are scored by the models of `backtest/model.json` on features computed from the live candles (`backtest/table/live.ts`, the recorder's function). The signs a call names become evidence items of the pool's candles, numbered after the evidence of the note. The committed models never state a direction (no threshold beat the baselines on held-out moves): every note says it is unclear. A note whose candles cannot be read states no call.
- The earlier rule (until 9 December 2026): one direction and a size band from the pace of the move and the latest trades. Its grades are kept, shown and counted apart. Until 8 December 2026 it expected a flat hour when the trades disagreed, and was right in 0 of 17 graded notes.
- A price is the close of the last candle that ended at or before its time and at most `GRADE_MAX_CANDLE_AGE_SEC` before it. A pool has no candle in a minute with no trades, so a gap is common. A gap is never filled: when no candle qualifies, the grade is stored as ungraded with its reason, and it is not in the hit rate. A pool that CoinGecko answers 404 for is stored as ungraded (`pool_not_found`) at once; a read that fails `GRADE_MAX_ATTEMPTS` runs in a row is stored as ungraded (`read_failed`).
- The same pool serves both prices: the pool whose page is the source of the note's price change. One call (`before_timestamp` at the end of the hour) returns the candles of both moments.
- A grade is stored once. A note not yet old enough (`GRADE_DELAY_SEC` plus `GRADE_SETTLE_SEC`) is left for the next run without a call. A run makes at most `GRADE_MAX_PER_RUN` candle reads (one per due note) and stops at an abort signal. A read that fails is tried again on the next run, up to `GRADE_MAX_ATTEMPTS`.
- A call's rate is its hits over its calls (size and risk: every graded note; direction: only the notes that stated one), with the baselines: the most common class of the train rows called every time, and a coin flip. The gain is the rate over the better baseline; the page leads with the call of the largest gain and shows the held-out figures from the model file, never a train rate. The page shows the edges stored with the grades, not the current config.
- Demo mode: the recorder's `--grades` pass records the candles of each recorded note's pool once its hour is over. With no stored grade, the page computes the grades from the fixtures. The fixture name holds the timeframe and the aggregate (`<pool>.minute.5.json`); a token whose candles are recorded, but not for `GRADE_CANDLE_MINUTES`, stops demo grading with an error. The page shows only the grades whose note the web view shows.
- Limits: one pool per note; the direction of a move over the window, not the cause; a small sample. The hit rate says how often the rule was right, not that it makes money.

## Demo mode

`DEMO_MODE=true` (the default) runs everything on fixtures committed under `packages/core/fixtures`: CoinGecko, Angler, Solana RPC and the LLM draft. A reader runs `npm ci && npm run movers -- explain <token>` with no key. Fixtures are recorded from the real APIs by one committed script that picks the tokens at record time, and shaped by the same Zod schemas, so a fixture that drifts from the API fails the schema tests.

In live mode without `ANGLER_API_KEY`, notes carry no news evidence; they never mix live prices with fixture news.

## Tests

A test stays only if it can catch a regression that a reader would see, or a wrong number. The suite has these layers. The first three run in `npm test`:

- Unit tests of the pure modules: the grounding check, the move detector, the grader, the schemas of external responses.
- Contract: `packages/core/src/util/files/fixtures.contract.test.ts` walks `packages/core/fixtures` and parses each file with the schema of its directory. A file in a directory with no schema fails the test, so a new fixture is covered without code.
- Integration: each `movers` command runs through `run()` in demo mode, and `explain` also runs in live mode. The outside APIs are fakes on a local port: Telegram and Discord (`packages/cli/src/testing/fake-server.ts`), and CoinGecko, Angler, the Solana RPC and the model (`packages/cli/src/testing/fake-apis.ts`). No test uses the real network.

- System: `npm run test:system` (CI job `system`) uses the built artifact from outside, in demo mode with no key in the environment: `next start` on the production build (every route found in `apps/web/app` answers 200 with its content and the CoinGecko attribution), each `movers` command as a new process, the MCP server through the official SDK client over stdio, the Telegram and Discord adapters posting to a local server, and the live-mode error of each command with a key missing. It needs `npm run build -w apps/web` first and stays out of `npm test`.
- E2E: `npm run test:e2e` (CI job `e2e`) drives Chromium on the production build in demo mode with no key, on a desktop and a phone screen. It follows what a user does (list, note, a source link in a new tab, Who knew from the list to an event and a buyer's explorer link, the header, the wallet field with a good, a bad and an unrecorded address), visits every page and state (note with news, with no news, with no matching Angler news, the Who knew list and its partial-coverage event, unknown notes), and on each page checks that nothing scrolls sideways and that axe finds no serious or critical violation. Screenshots are kept as CI artifacts and are never compared. It needs `npm run build -w apps/web` and `npx playwright install chromium` first.

- Live smoke: `.github/workflows/live-smoke.yml` loads the live instance every hour and opens an issue when the main page, a note, its data source link or the attribution is missing. It is a monitor and not a test of the code.

`npm run test:coverage` prints the coverage and writes `coverage/`. CI shows the numbers in the job summary and keeps the report as an artifact. There is no target.

## Stack

Versions checked on 8 December 2026 (npm registry, nodejs.org).

| Tool | Version | Why |
| --- | --- | --- |
| Node.js | 26 LTS | Current LTS. Runs TypeScript files directly (type stripping), so the CLI and adapters need no build step. |
| TypeScript | 7.0.2 | Strict typecheck (`tsc -b`). Code uses erasable syntax only, so Node can run it as is. |
| Zod | 4.6.7 | Schemas for env and for every external response. |
| Biome | 2.6.10 | Lint and format in one tool; `noExplicitAny` is an error. |
| Vitest | 5.1.2 | Tests. |
| gitleaks | 8.30.1 | Secret scan in the pre-commit hook and in CI. |
| Next.js, React, Tailwind | 16.5, 19.3, 4.3 | Web view, same stack and look as Angler News, so its news card ports directly. One chart, on the Who knew note, comes from `@angler-network/charts` 0.1.0. |
| `@modelcontextprotocol/sdk` | 1.32 | MCP server adapter. |
| Telegram | Bot API over `fetch` | One `sendMessage` call needs no library; grammY (1.48) would add a dependency and a polling framework this adapter never uses. |
| Discord | webhook over `fetch` | Posting a note needs no gateway client. |
| JSON-RPC over `fetch` | n/a | Solana RPC reads: `getAccountInfo` for the mint and, for a followed wallet, its token accounts, each validated with Zod, so `@solana/kit` would add a dependency and no value. |
| LLM | OpenAI-compatible endpoint (`openai` 7.71) or Anthropic API (`@anthropic-ai/sdk` 1.18) | `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL`, optional `LLM_BASE_URL` from env. Both sit behind one `NoteModel` interface and return structured output that a Zod schema validates. |

Next.js type-checks with the TypeScript JS API, which TypeScript 7 does not ship. The web app keeps its own `typescript` 6 dev dependency for `next build`; CI type-checks with TypeScript 7.

`npm run typecheck` covers the web code: it runs `tsc -b` for the packages, then `tsc --noEmit` in `apps/web` (its own `tsconfig.json`, because Next needs DOM types, JSX and bundler resolution, which the shared base config does not set). Both run through `node_modules/typescript/bin/tsc`, not the `tsc` command: the `typescript` 6 alias installs a second `tsc` that shadows TypeScript 7 in `node_modules/.bin`.

The web app loads core at run time with a dynamic import (`apps/web/src/core.ts`), not through the bundler. Core is TypeScript source that Node runs as is, and it finds its fixtures through `import.meta.dirname`, which the bundler does not set.

## Configuration

`packages/core/src/config/config.ts` is the only reader of `process.env`. `.env.example` lists every variable. Base URLs have defaults in the env variables of their domain (for example `sources/coingecko/config.ts`); keys have none. Logs and errors name a missing variable, never its value.
