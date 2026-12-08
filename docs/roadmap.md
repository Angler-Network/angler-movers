# Roadmap

Deadline: 15 December 2026, 23:59 UTC. The demo path comes first; polish comes after it works end to end.

## Phase 1: foundation (8 to 9 December)

- Workspace: TypeScript strict on Node LTS, lint, format, typecheck, tests, CI on GitHub Actions, gitleaks.
- Typed config from env. Coingecko client and Angler client with schema validation. Solana RPC reader. Demo mode from recorded fixtures.
- `docs/architecture.md`: components, data flow, the grounding model, why each library.

## Phase 2: demo path (9 to 11 December)

- Move detector: sharp moves from Coingecko gainers and losers, trending pools and a followed-token list.
- Evidence collector: price action, OHLCV, liquidity, onchain facts (Solana RPC) and news (Angler) for one move, each stored with its source.
- Note writer: an LLM writes the note only from collected evidence. A grounding check rejects any figure that has no source.
- CLI: `movers explain <token>` prints a note with sources.

## Phase 3: channels (11 to 13 December)

- Telegram and Discord delivery.
- MCP server that exposes the agent's tools.
- Wallet follow: connect a Solana wallet (Solana Actions or a signed message) to follow its tokens.

## Phase 4: ship (13 to 15 December)

- A live instance posting notes to a public Telegram channel.
- README complete: setup, "How Coingecko API is used", "How Solana is used", screenshots.
- 3-minute demo video: a real move, the note, the sources.
- Submission on Superteam Earn.
