# Angler Movers

An AI agent that tells you why a Solana token moved, and shows its sources.

When a token moves sharply, Angler Movers gathers the price action, the liquidity, the onchain data and the news about it, and writes a short note. Every number in the note links to the data behind it, and every claim links to the article. Notes go to Telegram or Discord, and the agent's tools are available as an MCP server.

> Built for the [Long Tail hackathon](https://superteam.fun/earn/hackathon/long-tail) (Coingecko API x Superteam), AI Agents track. Work in progress.

## Features

### Command line

Needs Node.js 26 and `npm ci`. With `DEMO_MODE=true` (the default) it runs on the recorded fixtures and needs no key.

```sh
npm run movers -- explain JUP      # also BONK and WIF in demo mode, or a mint address
npm run movers -- follow <wallet>  # also watch the coins of a Solana wallet
npm run movers -- notes            # the stored notes, newest first
npm run movers -- post <note-id> --to telegram   # or discord
npm run movers -- watch            # detector loop, every WATCH_INTERVAL_SEC; --once for one pass
```

`explain` resolves the symbol through the Coingecko search and the coin page, builds the move from the token's largest current change, collects the evidence, writes the note, stores it and prints it as Markdown with a link on every figure. `watch` stores each note and posts it to the channels whose settings are in `.env`. A failure prints one line and no stack. Notes are JSON files in `MOVERS_DATA_DIR` (a relative path is read from the repo root), and the web view reads the same folder.

### Follow a wallet

`movers follow <wallet address>` reads the public token accounts of a Solana wallet over RPC, for both the Token and the Token-2022 program. It drops empty accounts and keeps the `WALLET_MAX_MINTS` largest holdings by base-unit amount (amounts of different decimals are not comparable, so this only keeps spam from pushing out real holdings). It resolves each mint to a Coingecko coin through the onchain token route (`coingecko_coin_id`) and reads the coin page (`/coins/{id}`): a coin in the Coingecko "Stablecoins" category is left out, decided per coin, so a small stablecoin is left out too. The rest is stored in `followed-wallets.json` in `MOVERS_DATA_DIR`. `watch` reads that file on every pass and watches those tokens like the ones in `FOLLOWED_TOKENS`. A mint that is not a Coingecko coin is counted and never followed; a mint Coingecko rate limits (429) is counted and skipped, and the rest of the wallet is still resolved. Only the address is needed: nothing is signed. Following the same wallet again replaces what was stored for it.

The "Follow a wallet" field in the web view is a preview. It shows the tokens `movers follow` would follow and stores nothing, because the page is open to any visitor and the followed list drives the detector and the posts. It uses the lower `WALLET_PREVIEW_MAX_MINTS` limit and keeps the answer for each address for `COINGECKO_CACHE_TTL_SEC` seconds.

In demo mode only the recorded wallet can be followed: `AFwjsnQbacHEETvhqYuESR9GhGsgcUaWK55po5d9m9Y1`, a public wallet found as the fee payer of a swap in the recorded trades. Its token accounts were read from the public Solana RPC on 8 December 2026. Of its mints, only JUP and WIF have recorded Coingecko pages, so in demo mode the others (a stablecoin and one more coin) show as not followed.

### MCP server

`movers mcp` serves the agent's tools to an MCP client over stdio. It uses the same pipeline as the command line, so a note from a tool is the same grounded note, with a link on every figure. Each result has structured content (typed, with an output schema) and the Markdown render.

| Tool | Input | Result |
| --- | --- | --- |
| `detect_moves` | none | The moves not reported yet. It does not mark them as seen. |
| `explain_token` | `token`: a symbol or a mint | A grounded note. The note is stored. |
| `get_evidence` | `token` | The numbered evidence (`e1`, `e2`, ...) with a source link on each. |
| `list_notes` | none | The stored notes, newest first. |
| `get_note` | `id` | One stored note. |

A failure returns one line and an error flag. It never returns a stack or a key.

Stdout carries the protocol only, so do not start it with `npm run`: npm prints a header on stdout. Start Node on the file. Use the absolute path of this repository and run `npm ci` there once.

Claude Code:

```sh
claude mcp add angler-movers -- node /path/to/angler-movers/packages/cli/src/main.ts mcp
```

Claude Desktop: add this to `claude_desktop_config.json` (Settings, Developer, Edit Config), then restart the app.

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

`DEMO_MODE=true` runs on the recorded fixtures and needs no key. For live data, set `DEMO_MODE` to `false` and add the variables from `.env.example` to `env` (or to the `claude mcp add` command with `-e KEY=value`). Then ask the client, for example: "Why did this token move?" with a symbol the demo has recorded, or "List the moves you detect."

## How Coingecko API is used

Data provided by [CoinGecko](https://www.coingecko.com/en/api). The client is in `packages/core/src/sources/coingecko`.

| Route | Use |
| --- | --- |
| `/coins/markets` (category from `COINGECKO_MARKETS_CATEGORY`, and the `stablecoins` category, 1h and 24h change) | Solana movers: the category without stablecoins, largest change first |
| `/onchain/networks/solana/trending_pools` | Trending pools and their base tokens |
| `/onchain/networks/solana/tokens/{address}`, `/info`, `/pools` | Token price, volume, market cap, liquidity |
| `/onchain/networks/solana/tokens/{address}/top_holders` (`holders` from `COINGECKO_TOP_HOLDERS`) | Share of the supply held by the top holders. Needs a paid plan (Analyst or above); without it the note has no holder figure |
| `/onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}` | Price action |
| `/onchain/networks/solana/pools/{pool}/trades` | Latest trades |
| `/coins/{id}` | Links and contract addresses; the categories of a held coin, to leave out stablecoins |
| `/search` | Symbol to coin id, for `movers explain <symbol>` |

`/coins/top_gainers_losers` is not used. It has no filter for one chain, so it cannot give Solana movers only.

Each result carries the key-free route and a public page (Coingecko or GeckoTerminal) so that a note can link to its data. Live responses stay in memory for `COINGECKO_CACHE_TTL_SEC` seconds at most (300 is the ceiling). With `DEMO_MODE=true` the same client reads the responses recorded in `packages/core/fixtures/coingecko`.

## How Solana is used

To be written.

## What is new in this repository

The code in this repository was written from 8 December 2026 for the hackathon, except the parts listed below.

Reused from our existing Angler apps:

- News data comes from the Angler API, our existing crypto and finance news product, used as an external data source.
- The visual design (colors, type, components, chart style) is adapted from our Angler News and Angler Terminal web apps.
- `apps/web/app/globals.css`: the light theme tokens (`--app-*` colors, the Sora type, the framed shell) of Angler News, reduced to the tokens the web view uses.
- `apps/web/components/news-card.tsx`: the news card layout of Angler News (source line, time, headline link), without its auth, backend and market parts.
- `apps/web/components/change-badge.tsx` and `apps/web/components/token-avatar.tsx`: the up and down colors of Angler News, and its round ticker avatar (a circle with the first letters of the ticker, in a neutral color).
- Follow a wallet (`packages/core/src/wallet`): the rules of the wallet coin filter of Angler News (angler-news pull requests 108, 109 and 110). Token amounts add up per mint over both token programs and empty accounts are dropped; a token is a coin only when its mint resolves to a coin, never by its symbol; stablecoins are left out (by the Coingecko category of the coin); a failed read is an error, never an empty wallet. The code is new. Angler's coin registry and Jupiter are not used: the mint lookup and the stablecoin mark come from Coingecko data.
- To be completed with every other reused part as it is added.

## Setup

To be written: requirements, `.env.example`, running the agent, demo mode.

## Language model

The note writer works with two providers. Set `LLM_PROVIDER` in `.env`:

- `openai`: the OpenAI API or any OpenAI-compatible server (set `LLM_BASE_URL` for a server other than OpenAI). The reply is constrained by a strict JSON Schema response format.
- `anthropic`: the Anthropic API. The reply is constrained by a forced tool call whose input is the note.

Both need `LLM_API_KEY` and `LLM_MODEL`. Both return the same structured note, which is validated, checked for grounding (a numeral outside a placeholder, an unknown evidence id, a figure the sentence does not cite or a sentence with no source is rejected), retried once with the errors, and dropped if it still fails. Demo mode (`DEMO_MODE=true`) needs no key: it uses the recorded drafts in `packages/core/fixtures/llm`.

## Web view

`apps/web` is a Next.js app that lists the notes and shows each note with every figure and source clickable. It reads notes through `@angler-movers/core`, on the server. It shows the notes in the store; in demo mode, while the store is empty, it shows the notes built from the recorded fixtures.

```sh
npm run build -w apps/web
npm run start -w apps/web   # http://localhost:3000
```

## Screenshots

![The list of notes](docs/screenshots/web-list.png)

![One note: figures linked to their sources, the news card and the data behind the note](docs/screenshots/web-note.png)

## License

MIT
