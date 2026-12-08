# Angler Movers

An AI agent that tells you why a Solana token moved, and shows its sources.

When a token moves sharply, Angler Movers gathers the price action, the liquidity, the onchain data and the news about it, and writes a short note. Every number in the note links to the data behind it, and every claim links to the article. Notes go to Telegram or Discord, and the agent's tools are available as an MCP server.

> Built for the [Long Tail hackathon](https://superteam.fun/earn/hackathon/long-tail) (Coingecko API x Superteam), AI Agents track. Work in progress.

## Features

To be written as features land.

## How Coingecko API is used

Data provided by [CoinGecko](https://www.coingecko.com/en/api). The client is in `packages/core/src/sources/coingecko`.

| Route | Use |
| --- | --- |
| `/coins/markets` (category from `COINGECKO_MARKETS_CATEGORY`, and the `stablecoins` category, 1h and 24h change) | Solana movers: the category without stablecoins, largest change first |
| `/onchain/networks/solana/trending_pools` | Trending pools and their base tokens |
| `/onchain/networks/solana/tokens/{address}`, `/info`, `/pools` | Token price, supply, holders, authorities, liquidity |
| `/onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}` | Price action |
| `/onchain/networks/solana/pools/{pool}/trades` | Latest trades |
| `/coins/{id}` | Links and contract addresses |

`/coins/top_gainers_losers` is not used. It has no filter for one chain, so it cannot give Solana movers only.

Each result carries the key-free route and a public page (Coingecko or GeckoTerminal) so that a note can link to its data. Live responses stay in memory for `COINGECKO_CACHE_TTL_SEC` seconds at most (300 is the ceiling). With `DEMO_MODE=true` the same client reads the responses recorded in `packages/core/fixtures/coingecko`.

## How Solana is used

To be written.

## What is new in this repository

The code in this repository was written from 8 December 2026 for the hackathon, except the parts listed below.

Reused from our existing Angler apps:

- News data comes from the Angler API, our existing crypto and finance news product, used as an external data source.
- The visual design (colors, type, components, chart style) is adapted from our Angler News and Angler Terminal web apps.
- To be completed with every other reused part as it is added.

## Setup

To be written: requirements, `.env.example`, running the agent, demo mode.

## Language model

The note writer works with two providers. Set `LLM_PROVIDER` in `.env`:

- `openai`: the OpenAI API or any OpenAI-compatible server (set `LLM_BASE_URL` for a server other than OpenAI). The reply is constrained by a strict JSON Schema response format.
- `anthropic`: the Anthropic API. The reply is constrained by a forced tool call whose input is the note.

Both need `LLM_API_KEY` and `LLM_MODEL`. Both return the same structured note, which is validated, checked for grounding (a numeral outside a placeholder, an unknown evidence id, a figure the sentence does not cite or a sentence with no source is rejected), retried once with the errors, and dropped if it still fails. Demo mode (`DEMO_MODE=true`) needs no key: it uses the recorded drafts in `packages/core/fixtures/llm`.

## Screenshots

To be added.

## License

MIT
