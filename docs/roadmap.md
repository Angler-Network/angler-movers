# Roadmap

Deadline: 15 December 2026, 23:59 UTC. The demo path comes first; polish comes after it works end to end.

## Phase 1: foundation (8 to 9 December)

- Workspace: TypeScript strict on Node LTS, lint, format, typecheck, tests, CI on GitHub Actions, gitleaks.
- Typed config from env. CoinGecko client and Angler client with schema validation. Solana RPC reader. Demo mode from recorded fixtures.
- `docs/architecture.md`: components, data flow, the grounding model, why each library.

## Phase 2: demo path (9 to 11 December)

- Move detector: sharp moves from CoinGecko gainers and losers, trending pools and a followed-token list.
- Evidence collector: price action, OHLCV, liquidity, onchain facts (Solana RPC) and news (Angler) for one move, each stored with its source.
- Note writer: an LLM writes the note only from collected evidence. A grounding check rejects any figure that has no source.
- CLI: `movers explain <token>` prints a note with sources.

## Phase 3: channels (11 to 13 December)

- Telegram and Discord delivery.
- MCP server that exposes the agent's tools.
- Wallet follow: follow the tokens of a Solana wallet, from its address (`movers follow`) or the read-only "Connect wallet" button of the web view. It signs nothing.

## Phase 3b: "Who knew?" headline feature (8 to 12 December, top priority)

Added on 8 December, on top of everything above. Nothing built is dropped.

- News arrival: the Angler realtime channel (`POST /v1/ws/ticket`, `coin.*` channels) or a short poll; map the news coin to a Solana mint with CoinGecko data.
- Trade buffer (superseded for Who knew notes by the trades range route, which has no 300-trade limit; the buffer now serves the "Early buyers are active" notes): the trades route returns at most 300 recent trades (about one minute on a busy pool). Keep a short rolling buffer of trades for the pools in scope (followed and trending tokens), within the call budget, and add a filtered call for large trades (`trade_volume_in_usd_greater_than`) that reaches further back.
- Pre-news flow: for the window before `published_at`, buy and sell volume, wallet count and largest buyers, against the same pool's earlier flow; the covered window is part of the result.
- Note section and its own view (web, CLI, MCP), every figure sourced, every wallet linked to an explorer, the "buyers before publication" wording.
- Repeat early buyers: wallets that were among the largest buyers before more than one news item, kept in the store. Every view of the list states the windows its data covers.
- Early buyers are active: a repeat early buyer buys, in a buffered pool, a token with no item in the Angler feed. Only buffered pools are read; the note states the Angler check, the buffer range and the limits.
- Demo mode: one recorded news event with its trades, recorded by the fixture recorder.

## Phase 3c: self-grading (8 to 12 December)

- Three calls per note (size, risk and direction), each from a small model fitted on past moves ([docs/backtest.md](backtest.md)), graded one hour later against the pool's minute candles; `movers grade`, a grading step in `movers watch`. The direction call is stated only when it beats its baselines, and it has not so far.
- Public track record page `/grades`, with the held-out backtest next to the live rate of each call, and the method on `/grades/method`. Demo mode grades the recorded notes from recorded candles.

## Phase 4: ship (13 to 15 December)

- Not built: a public Telegram channel for the live instance. The agent posts to Telegram and Discord when a bot token and a chat are set (see the README); the live instance shows the notes on its web view.
- README complete: setup, "How CoinGecko API is used", "How Solana is used", screenshots.
- Published: [the demo video](https://youtu.be/BoDPg5jiccY), under 3 minutes. [docs/demo-script.md](demo-script.md) is its script, shot by shot, with the URL of each shot. `DEMO_VIDEO_URL` links it from the site footer.
- Submission on Superteam Earn.
