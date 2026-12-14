# Deploy

This page tells the person who runs the live instance how to start Angler Movers from the Docker image. It does not deploy anything. The owner does that.

## What runs

One image has four long-running commands. They share the same code and the same data folder.

| Process | Command | Job | Port |
| --- | --- | --- | --- |
| Web view | `next start` (the image default) | Shows the stored notes. Each figure links to its source. | 3000 (HTTP) |
| Watcher | `movers watch` | Finds moves, writes notes, stores them, posts them to Telegram and Discord. | none |
| Alerts bot | `movers bot` | Answers the personal Telegram alerts bot (`/watch`, `/follow`, `/min`, `/list`, `/stop`) and stores each chat's list. Run one instance. Needs `TELEGRAM_ALERT_BOT_TOKEN`; the watchers need the same variable to send the alerts. | none |
| Who knew watcher | `movers whoknew watch` | Listens for news about Solana tokens, keeps the trade buffer of the pools in scope, writes a Who knew note for each news event, writes the "Early buyers are active" notes, stores them and posts them. | none |

The MCP server (`movers mcp`) is a third command. It talks over stdio and opens no port of its own. An MCP client starts it with `docker run -i --rm`. The web view also serves MCP over HTTP at `/mcp`. See [Run the MCP server](#run-the-mcp-server).

### Why one image

Both processes load the same `packages/core` source, the same fixtures and the same `node_modules`. The web app loads core at run time, so it needs the full workspace. Two images would copy the same 500 MB of dependencies twice. One image is smaller on disk and has one build to check.

The image uses `node:26-alpine3.25` (Node 26.14.0, checked on 8 December 2026); the code needs Node.js 24 or later. It is 941 MB. The same image on `node:26-trixie-slim` is 1.05 GB. The image runs as the user `node` (uid 1000). It has no secrets: all settings come from environment variables at run time.

## Environment variables

`.env.example` lists every variable, with its default and a comment. Do not copy the list here.

The image sets two variables that you must not override:

- `MOVERS_DATA_DIR=/data` is the data volume.
- `PORT=3000` is the port of the web view. Map it to another host port with `-p`.

An `.env` file made from `.env.example` has `MOVERS_DATA_DIR=data`. If you pass that file with `docker run --env-file`, set `-e MOVERS_DATA_DIR=/data` after it. `compose.yaml` does this for you.

Demo mode (`DEMO_MODE=true`, the default) needs no key. In live mode (`DEMO_MODE=false`) every process stops with a configuration error if `COINGECKO_API_KEY` is missing. The watcher (`movers watch`) also needs `LLM_API_KEY` and `LLM_MODEL`, because it writes move notes. The web view and the Who knew watcher start without them: the Who knew notes never call the model. The web view needs them only when a visitor asks about a token that has no fresh note, and then it says why the note could not be written. Give the web view and both watchers the same variables. The Who knew watcher also needs `ANGLER_API_KEY` in live mode: without it, it stops with a configuration error, and a key that Angler rejects (HTTP 401 or 403) stops it with the line "Angler rejected the key (HTTP 401). Check ANGLER_API_KEY." and exit code 1.

## Memory

Measured on 8 December 2026 with Docker 29.7.2, in demo mode, on the image in this repository. The numbers are the resident set size (RSS) of the Node process. The second number is the cgroup memory that `docker stats` shows.

| Process | After start | After 35 requests, or one full pass | `docker stats` |
| --- | --- | --- | --- |
| Web view | 208 MB | 235 MB | 132 MiB |
| Watcher | n/a | 134 MB | 67 MiB |
| Who knew watcher | not measured | not measured | not measured |

Live mode adds the size of the API answers and the model reply. We did not measure live mode, except for the wallet preview: reading the token accounts of a wallet takes about 12 KB of memory for each account, so the web preview stops at `WEB_WALLET_MAX_ACCOUNTS` (default 10,000, about 120 MB on top of the web view) and never holds a larger answer. Measured on 9 December 2026 with `/usr/bin/time -v` on the public node: a wallet with 8,935 token accounts peaks at 178 MB for the whole Node process, and a wallet with far more accounts is refused at 147 MB after 3 s. Before the limit, the same address passed 735 MB in 15 s, above the 512 MB limit of the web view. Use these limits as a start and watch the real use:

- Web view: 768 MB, with `NODE_OPTIONS=--max-old-space-size=384`.
- Watcher: 256 MB.
- Who knew watcher: 512 MB, with `NODE_OPTIONS=--max-old-space-size=384`. It keeps the trade buffer in memory while it polls (`PRENEWS_MAX_POOLS` pools, each with up to `PRENEWS_BUFFER_SPAN_SEC` seconds of trades), and the backfill reads the news of `WHOKNEW_BACKFILL_DAYS` days.

The Who knew notes are the largest data the processes read: one note is 150 to 300 KB on disk, most of it the raw trades of its pools. A list reads the notes four at a time and keeps them without those trades; only the page of one note reads them. Measured on 13 December 2026 with the 268 notes of the live store:

| Read | Peak heap before | Peak heap now |
| --- | --- | --- |
| One list of the notes | 187 MB | 75 MB |
| One list and the repeat-buyers report | 330 MB | 134 MB |
| Four lists at once | 666 MB | 184 MB |

Before, the web view ran out of its 512 MB in 7.5 s after start: it built two reports at once, each reading every note whole. Now, under a 256 MB heap, the web view holds 407 MB of RSS after start (the reports included) and 468 MB after 21 requests to the heaviest pages at once. That fits 512 MB with little room, so give it the limits above. The heap grows with the number of notes: watch `docker stats` as the store grows.

## Data volume

The notes, the Who knew notes (`whoknew/`), the "Early buyers are active" notes (`early-active/`), the grades (`grades/`), the list of seen moves (`detector-seen.json`), the followed wallets (`followed-wallets.json`), the lists of the alerts bot by chat id (`telegram-subscriptions.json`), the trade buffer (`prenews-trades.json`), the seen news (`whoknew-seen.json`, which records the note format each id was decided under: after a format change the start-up back-fill decides those ids again) the Who knew events that wait for their note (`whoknew-pending.json`) and the hourly counts of what the Who knew watcher read, skipped and wrote (`whoknew-activity.json`, shown in the status line and `/api/health`) are JSON files in `/data`. The web view and the watchers must mount the same volume. If they do not, the web view shows no new notes.

- Use a named volume (`-v movers-data:/data`). Docker gives it to the user `node`.
- With a bind mount, make the folder writable first: `chown 1000:1000 <folder>`. Without this, `movers explain` and `movers watch` fail to store a note.
- Back up the volume if you want to keep the notes. The image does not need it.

### Notes from an earlier version

Every stored note (move, Who knew, "Early buyers are active") and every grade holds a `format` number. The number is the version of the note text rules, and the code keeps it in `NOTE_FORMATS` (`packages/core/src/store/format.ts`), one number per kind: `move` (move notes and their grades) and `whoknew` (Who knew notes, "Early buyers are active" notes and the seen store of the news arrival). Raise the number of the kind whose text changes, and only that one, in the change that alters what a note says or checks: a new wording rule, a new check, a changed link or figure. A fix that only changes layout or a bug that never reached the note text does not need a bump. A file with no `format` counts as format 0.

The web view, the CLI lists and the MCP lists show only notes of the current format. Each list says how many it left out: "N older notes written by an earlier version are not shown." The files stay in the volume and nothing deletes them.

The grades and the repeat early buyers list (and the list of watched wallets built from it) are the exception. They read figures that a change of the note text does not alter: the wallet, the USD bought and sold, the window and its coverage. A grade of every format stays. The repeat early buyers list also reads a Who knew note of an earlier format, with the text hidden ("the note text is hidden because the rules for notes changed"), if two checks pass: the note was written at `MAPPING_RULES_FORMAT` or later (a note keeps no Angler entities, so a note written before the entity rules cannot be checked against them), and the subject rule, run again on the stored title and the stored quote, still links the news to the token. Raise `MAPPING_RULES_FORMAT` in the change that alters the rules which link a news item to a token. The list says how many older notes it did not read.

After a deploy that raises a number of `NOTE_FORMATS`, the stored notes of that kind written by the earlier build vanish from the views; the other kind stays. To fill them again:

- Move notes: the watcher writes new ones. `movers explain <symbol>` writes one now.
- Who knew notes: the Who knew watcher writes them again on start (`WHOKNEW_BACKFILL_ON_START`, the last `WHOKNEW_BACKFILL_DAYS` days, at most `WHOKNEW_BACKFILL_MAX_CALLS` CoinGecko calls a start; it keeps its progress per note format, so a new format is read again). `movers whoknew backfill` does the same by hand, and `movers whoknew <news id>` writes one note again over the file of the same id.
- A note you have read and still trust: add `"format": <current number of its kind>` to its file.

## Run it

GitHub Actions builds the image on every push to `main` (`.github/workflows/image.yml`, on GitHub-hosted runners) and pushes it to the GitHub container registry with two tags:

- `ghcr.io/angler-network/angler-movers:main`: the latest build of `main`.
- `ghcr.io/angler-network/angler-movers:sha-<short commit>`: one build, for a pinned deploy or a rollback.

The package is public, so the host pulls it without a login. If it is ever made private, run `docker login ghcr.io` on the host first with a token that has only the `read:packages` scope.

Every image carries the commit it was built from (the build argument `GIT_SHA`, which sets `MOVERS_COMMIT`; do not set it by hand). `GET /api/health` answers with it, for example `{"status":"ok","commit":"<sha>", ...}`, with more fields: `demo`, `lastCheckAt`, `watchers` (`running` or `stopped`), `dependencies` (the state of each service) and `whoKnew` (what the Who knew watcher read, skipped and wrote in the last `WHOKNEW_ACTIVITY_HOURS` hours). In live mode `status` is `degraded` when a service is failing or no watcher finished a pass in `STATUS_STALE_SEC` seconds (1200 by default). The answer is HTTP 200 in both cases. After a deploy, compare the commit with `main` to know the new image is live. The container health check uses the same route.

Do not build the image on the host. Pull it:

```sh
docker pull ghcr.io/angler-network/angler-movers:main
```

### With Docker Compose

`compose.yaml` runs the web view, the watcher and the Who knew watcher on one volume. It reads `.env` if the file exists.

```sh
cp .env.example .env      # then fill in the keys, or keep DEMO_MODE=true
docker compose pull
docker compose up -d
docker compose logs -f watch whoknew
```

The web view listens on port 3000 of the host. If that port is busy, set `WEB_PORT`, for example `WEB_PORT=8080 docker compose up -d`. To stop it, run `docker compose down`. The volume stays. Add `-v` to delete it.

### With plain Docker

```sh
docker volume create movers-data

docker run -d --name movers-web -p 3000:3000 \
  --env-file .env -e MOVERS_DATA_DIR=/data \
  -v movers-data:/data ghcr.io/angler-network/angler-movers:main

docker run -d --name movers-watch \
  --env-file .env -e MOVERS_DATA_DIR=/data \
  -v movers-data:/data ghcr.io/angler-network/angler-movers:main movers watch

docker run -d --name movers-whoknew \
  --env-file .env -e MOVERS_DATA_DIR=/data \
  -v movers-data:/data ghcr.io/angler-network/angler-movers:main movers whoknew watch
```

The image has the web health check too. It reports `unhealthy` for a watcher because a watcher has no port. Ignore it, or add `--no-healthcheck` to the watcher command.

### Try it in demo mode

No key is needed. This prints a note from the recorded fixtures:

```sh
docker run --rm -v movers-data:/data ghcr.io/angler-network/angler-movers:main movers explain <symbol>
```

The recorded symbols are in `packages/core/fixtures/manifest.json` (see the "Run the demo" section of the README). Then open `http://localhost:3000`. The web view lists the stored note.

### Run the MCP server

```sh
docker run -i --rm -v movers-data:/data -e DEMO_MODE=true ghcr.io/angler-network/angler-movers:main movers mcp
```

Put this command in the MCP client settings. Keep `-i` and do not use `-t`: stdout carries the protocol only.

## Health check

The image checks `GET /api/health` on `PORT` every 30 seconds. `docker ps` shows `healthy` when the web server answers and its settings load. The check does not read the data folder: a broken volume shows on the pages, not in the health check.

## Live mode

The live instance needs these settings:

- `DEMO_MODE=false`.
- `COINGECKO_API_TIER=pro`, with the hackathon key in `COINGECKO_API_KEY`.

Live responses stay in memory for `COINGECKO_CACHE_TTL_SEC` seconds (default 120, at most 300). This cache keeps the number of calls inside the plan. Do not set the value to 0 in a long-running process.

## Who knew watcher

`movers whoknew watch` writes the notes of the Who knew pages (`/who-knew`). Run one instance only: two would poll the same pools twice and write the same notes twice.

- It needs `DEMO_MODE=false`, `ANGLER_API_KEY` and the CoinGecko key. It does not need the language model: it writes each note from templates.
- It polls the trades of the pools in scope (followed tokens first, then trending pools) every `PRENEWS_POLL_INTERVAL_SEC` seconds, two calls per pool, plus one call for the trending pools and one for each followed token. Only the "Early buyers are active" notes read this buffer. With the defaults (10 pools, 300 seconds, no followed token) that is about 250 calls an hour. Each news event costs 5 CoinGecko calls on a usual pool (the token's pools, then a candle call and a trades range call for each of two pools), and one more range call for each further 300 trades of its 30 minutes, at most `COINGECKO_TRADES_RANGE_MAX_PAGES` for each pool. `WHOKNEW_MAX_PER_HOUR` (default 30) caps the analyses an hour. At start, the watcher reads the news of the last `WHOKNEW_BACKFILL_HOURS` hours (default 24) page by page, newest first: a busy day is about 80 pages of 700 KB each, read once, and the analyses it starts count against that cap.
- A note is written `WHOKNEW_ANALYSIS_DELAY_SEC` seconds after the publication, so the price after it has some candles. When the `WHOKNEW_AFTER_HORIZON_SEC` horizon has not ended by then, the note says so, and the candles are read again once after it (one OHLCV call per pool). If the container stops during either wait, the event is kept in `whoknew-pending.json` and continues at the next start.
- It also checks, after each trade poll, whether a repeat early buyer buys a token with no item in the Angler feed. It reads the Angler feed at most `EARLY_ACTIVE_MAX_PER_HOUR` (20) times an hour. See the README, "Early buyers are active".
- It posts each note to the channels that are set up, like the watcher does. A post longer than the channel limit keeps the headline, the coverage and the limits, with a link to the full note when `NOTE_BASE_URL` is set.
- A Who knew note reads its window with the trades range route, so a start with an empty buffer does not make its window partial. The route needs a paid CoinGecko plan.

## Live smoke check

`.github/workflows/live-smoke.yml` checks the live instance every hour from GitHub. Set the repository variable `LIVE_BASE_URL` (for example `https://movers.angler.network`) to turn it on. The check loads the main page, opens the first stored note, and looks for a CoinGecko or GeckoTerminal source link and the "Powered by CoinGecko API" line. It fails if the store is empty. On a failure it opens one issue with the label `live-smoke`, and it closes the issue when the check passes again.

## Language model

The note writer calls any OpenAI-compatible chat completions endpoint. To use a gateway, set these variables:

```sh
LLM_PROVIDER=openai
LLM_BASE_URL=https://gateway.example.com/v1
LLM_API_KEY=<key of the gateway>
LLM_MODEL=<model name that the gateway serves>
```

Leave `LLM_BASE_URL` empty to use the OpenAI API. Set `LLM_PROVIDER=anthropic` to use the Anthropic API. `LLM_TIMEOUT_MS` (default 60000) sets how long the watcher waits for the model: with `LLM_STREAM=true` (OpenAI-compatible servers, off by default), the longest gap between two parts of the reply. Each process (web view, watcher, Who knew watcher) runs at most `LLM_MAX_CONCURRENCY` model calls at once (default 2); a call over the limit waits. A connection failure is tried again `LLM_CONNECT_RETRIES` times (default 2), and the log line names its cause (for example `UND_ERR_SOCKET: other side closed`) and how long the call ran.

## What the operator must provide

| Item | Variable | Needed for |
| --- | --- | --- |
| CoinGecko API key (hackathon plan) and tier | `COINGECKO_API_KEY`, `COINGECKO_API_TIER` | All live data. Required in live mode. The top holders share needs a paid plan, which the hackathon key has. |
| Model key and model name; gateway URL if used | `LLM_API_KEY`, `LLM_MODEL`, `LLM_BASE_URL` | Writing move notes. Required by the watcher in live mode. The Who knew notes never use it. |
| Telegram bot token and chat id | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Posts to Telegram. Both are needed. |
| Discord webhook URL | `DISCORD_WEBHOOK_URL` | Posts to Discord. |
| Angler API key | `ANGLER_API_KEY` | News in notes. Without it, live notes have no news, and the Who knew watcher does not start. |
| Solana RPC URL | `SOLANA_RPC_URL` | Optional. The public node is enough for supply, authorities and wallet accounts. |
| Tokens to follow | `FOLLOWED_TOKENS` | Optional. Comma-separated mints. |
| A host name, TLS and a reverse proxy | none | The web view serves plain HTTP and has no login. |

A channel is on only when all its settings are set. The watcher posts to every channel that is on.

## Security notes

- The web view has no login. Any visitor can read the notes and use the wallet preview. Put it behind a reverse proxy that adds TLS.
- Never put a key in the image, in `compose.yaml` or in a log. Give keys to the container through `.env` or the secret store of the host.
- `.dockerignore` keeps `.env*`, `data/` and `node_modules` out of the build.
