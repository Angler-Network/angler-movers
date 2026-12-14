# Commands and settings

```sh
npm run demo                                     # the Who knew note of the recorded event, in demo mode
npm run movers -- explain <symbol|mint>          # one note for one token
npm run movers -- watch [--once]                 # detect moves, write and post notes, grade
npm run movers -- notes                          # the stored notes, newest first
npm run movers -- post <note-id> --to telegram   # or discord
npm run movers -- whoknew <news-id|symbol|mint>  # the Who knew notes of a news item or a token
npm run movers -- whoknew verify <news-id|symbol|mint>  # compare a stored note with its record on chain
npm run movers -- whoknew buyers                 # repeat early buyers
npm run movers -- whoknew active                 # early buyers are active
npm run movers -- whoknew backfill               # Who knew notes for the news of the last 30 days
npm run movers -- whoknew watch                  # news arrival, trade buffer, Who knew notes
npm run movers -- follow <wallet>                # also watch the coins of a Solana wallet
npm run movers -- bot                            # answer the personal Telegram alerts bot
npm run movers -- grade                          # grade the notes whose hour is over
npm run movers -- mcp                            # serve the tools over stdio
npm run movers -- help                           # the usage text (also `-h` and `--help`)
```

Options:

| Option | Commands | What it does |
| --- | --- | --- |
| `--window 1h\|6h\|24h` | `explain` | The window of the note. Without it, the note uses the largest change of the token. |
| `--force` | `explain` | Writes a new note even when one is younger than its window. The older one stays in the list. |
| `--once` | `watch` | Runs one pass and stops. |
| `--markdown` | `demo`, `explain`, `whoknew`, `whoknew buyers`, `whoknew active` | Prints the Markdown note, with a link on every figure. The commands print Markdown by themselves when the output is piped. |
| `--days <n>` | `whoknew backfill` | Days of news to read (30 at most, and `WHOKNEW_BACKFILL_DAYS` by default). |
| `--max-calls <n>` | `whoknew backfill` | Stops after this many CoinGecko calls (`WHOKNEW_BACKFILL_MAX_CALLS` by default). |
| `--to telegram\|discord` | `post` | The channel to post the stored note to. |

`whoknew verify` computes the hash of each stored note again and compares it with the memo that the chain holds (`NOTE_COMMIT_RPC_URL`, else `SOLANA_RPC_URL`). A note stored without `NOTE_COMMIT_SECRET_KEY` has no record on chain, and the command says so in one line. Notes are JSON files in `MOVERS_DATA_DIR` (Who knew notes in its `whoknew` subfolder). A relative path is read from the repository root. The web view reads the same folder. A failure prints one line and no stack.

## Pages of the web view

| Page | What it shows |
| --- | --- |
| `/` | The home page: a field to ask about a token, "The agent now" with the run in progress, "Moving now" with the tokens that moved and their notes, and "Before the news" with the strongest Who knew note. With no stored note, it shows the notes built from the recorded data. |
| `/who-knew` | The Who knew notes. Each card says how many buyers before publication the note lists ("3 buyers before publication"), or the smallest total a wallet needed to be listed ("No buyer above $100.00"). The home page leads with the highest scoring note of the last `WHOKNEW_LEAD_HOURS` hours whose verdict says unusual buying or selling (the one with the flow furthest from normal and the largest price change after), and with the newest note that lists a buyer ("The latest note") when none of that time is flagged. The list can be put in order "Strongest first" and filtered to "Unusual flow" or "With a price move" (`?order=strongest&show=unusual`). `/who-knew/<news id>-<mint>` shows one; the news id alone (`/who-knew/<news id>`) opens it too. |
| `/who-knew/buyers` | The repeat early buyers |
| `/who-knew/active` | Early buyers that are active |
| `/who-knew/tx/<signature>` | One transaction that is the largest purchase of a wallet before more than one news item: the headlines, the amount once, and the block time read on Solana |
| `/notes/<id>` | One move note: the move, the sentences with a source link on each figure, the news, the holders and the data behind the note |
| `/run` | A recorded run of the agent, step by step; `/run?note=<id>` opens the run of one note |
| `/ask?q=<symbol or mint>` | The answer to "why did this token move?": the note when one is fresh, the agent at work while it writes one, or why there is no answer |
| `/token` | Where the search field lands: a symbol or a mint of one token opens its page |
| `/token/<mint>` | What the agent holds about one token: its Who knew notes and its current move |
| `/alerts` | The personal Telegram alerts: the bot link, what a list matches and the commands (shown when `TELEGRAM_ALERT_BOT_USERNAME` is set) |
| `/grades` | The track record |
| `/grades/method` | How the calls are made and graded |
| `/notes/<id>/image`, `/who-knew/<id>/image` | The share picture of a note (1200 x 630), for a link preview. |

Routes that are not pages:

| Route | What it gives |
| --- | --- |
| `/api/who-knew`, `/api/moves`, `/api/wallets`, `/api/wallets/track-record`, `/api/wallets/<address>`, `/api/grades` | The read-only JSON of the stored notes, with the OpenAPI schema at `/api/openapi.json`. [docs/agents.md](agents.md) has the query and the limit of each. |
| `/api/health` | The status of the instance: `status` (`ok` or `degraded`), the `commit` of the image, `demo`, `lastCheckAt`, `watchers` (`running` or `stopped`), the state of each service in `dependencies`, and what the Who knew watcher read, skipped and wrote in the last `WHOKNEW_ACTIVITY_HOURS` hours in `whoKnew`. It never holds a key, a URL or an error body. Watchers count as stopped when none finished a pass in `STATUS_STALE_SEC` seconds (1200 by default). |
| `/mcp` | The MCP server over Streamable HTTP. It reads the stored notes only. See [MCP server](mcp.md). |
| `/llms.txt` | The summary for agents, as plain text. |
| `/sitemap.xml`, `/robots.txt` | Every page and every stored note, and the crawl rule (all pages are public). |
| `/api/agent`, `/api/ask/<id>`, `/api/token-suggest` | Routes of the pages themselves. They may change. |

## Live mode

Copy [`.env.example`](../.env.example) to `.env`. It has every variable with its default and a comment for each one. The table below lists the ones you set first. A blank value counts as unset. `.env` is ignored by git. Never put a real key in `.env.example`.

```sh
cp .env.example .env
```

Set `DEMO_MODE=false` and these variables:

| Variable | Needed | What changes |
| --- | --- | --- |
| `COINGECKO_API_KEY`, `COINGECKO_API_TIER` | Yes | All prices, pools, candles and trades come live from CoinGecko. The tier is `pro` (paid plan) or `demo` (free key). The top holders route needs a paid plan. |
| `LLM_API_KEY`, `LLM_MODEL` | Only to write a move note (`explain`, `watch`, the MCP tool `explain_token`, and the "Why did this token move?" field of the web view when it has to write a new note) | A language model writes the move notes. The Who knew notes, `whoknew buyers`, `whoknew active`, `whoknew backfill`, `follow`, `notes`, `grade` and the web view never call it and run with the CoinGecko and Angler keys alone. See [Language model](#language-model). `LLM_PROVIDER` and `LLM_BASE_URL` choose the provider. For an OpenAI-compatible server the path is part of `LLM_BASE_URL`: most servers need `/v1` (`https://llm.example.com/v1`). A wrong path answers HTTP 401 or 404. |
| `ANGLER_API_KEY` | For news | News comes from the Angler API. Without the key, live move notes carry no news (they never mix live prices with recorded news), and `movers whoknew watch` stops with a configuration error. A key that Angler rejects (HTTP 401 or 403) stops it with one line that names `ANGLER_API_KEY` and exit code 1, so `restart: on-failure` and a health check see the failure. |
| `SOLANA_RPC_URL` | No | The default is the public Solana node. |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | No | Post notes to Telegram. |
| `DISCORD_WEBHOOK_URL` | No | Post notes to Discord. |
| `TELEGRAM_ALERT_BOT_TOKEN`, `TELEGRAM_ALERT_BOT_USERNAME`, `ALERTS_MAX_TOKENS`, `ALERTS_MAX_WALLETS`, `ALERTS_MAX_CHATS`, `ALERTS_POLL_TIMEOUT_SEC`, `ALERTS_RETRY_SEC` | No | The personal Telegram alerts bot. See [Personal alerts](features.md#personal-telegram-alerts). |
| `FOLLOWED_TOKENS`, `MOVE_THRESHOLD_PCT`, `MOVE_MIN_RESERVE_USD`, `MOVE_MIN_VOLUME_SHARE`, `WATCH_INTERVAL_SEC` | No | The move detector. A pool below `MOVE_MIN_RESERVE_USD` of reserve (default 10000 USD) is not read: a token with no larger pool gets no note. Of the pools that traded in the window, one with less than `MOVE_MIN_VOLUME_SHARE` (default 0.01, 1 percent) of the volume of the busiest pool is not the top pool. |
| `LLM_MAX_CONCURRENCY`, `LLM_STREAM`, `LLM_CONNECT_RETRIES`, `LLM_RETRY_BACKOFF_MS` | No | How model calls run. At most `LLM_MAX_CONCURRENCY` (default 2, at most 3) run at once in one process; further calls wait, they do not fail. `LLM_STREAM` (default false, OpenAI-compatible servers only) streams the reply, so a slow reply is not cut while it is written; `LLM_TIMEOUT_MS` is then the longest gap between two parts. A call that could not reach the model is tried `LLM_CONNECT_RETRIES` (2) more times, after `LLM_RETRY_BACKOFF_MS` (2000) and twice that. The error line names the cause and how long the call ran. |

If a required variable is missing, the command stops and names the variable. It never prints the value of a key. `npm run movers` and the web view read `.env` in the repository root. The MCP server does not read `.env`. It reads only the environment that the MCP client gives it (see [MCP server](mcp.md)).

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

If a note fails, the agent retries once with the errors. If it fails again, the agent drops the note. The renderer fills in each stored value with its link. The Who knew notes, the "No matching Angler news" section and the grades use fixed templates and rules: the model does not write them. Demo mode uses the recorded drafts in `packages/core/fixtures/llm`. [docs/architecture.md](architecture.md) has the design and its limits.
