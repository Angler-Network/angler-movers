# Angler Movers: Agent Instructions

These instructions apply to every coding agent and contributor. Read them before you change anything.

## Product

Angler Movers is an AI agent that explains why a Solana token moved.

Headline feature, "Who knew?" (in development, see docs/roadmap.md Phase 3b):

- When a news item about a Solana token arrives, the agent reads the recent trades in the token's top pools from Coingecko. It measures the flow before the article was published: buy and sell volume, the number of wallets and the largest buyers. It compares them with the same pool's earlier flow.
- The trades range route (`/onchain/networks/{network}/pools/{pool}/trades/range`, absolute `from` and `to`, cursor paging) returns the trades of any window, so the agent reads the window and the baseline before the article directly, also for old news. A read can still be cut, by the page limit on a busy pool or by the index lag on fresh news.
- The note says when the news came out, what was bought before it and by which wallets (each address linked to an explorer), and what the price did after.
- The store keeps a list of "repeat early buyers": wallets that were among the largest buyers before more than one news item.
- Wording rule: these are "buyers before publication" and "repeat early buyers". A note or a view never accuses anyone of insider trading. Each one states what the data shows, the time window the data covers, and its limits.

It also watches market moves with Coingecko data (top gainers and losers, trending pools, sharp price changes on tokens the user follows). For each move it gathers the price action, the liquidity and the news about the token, and writes a short note. Every number and every claim in the note links to the data or the article behind it. It posts the note to Telegram or Discord and exposes its tools as an MCP server.

Data:

- Coingecko API: prices, OHLCV, onchain pools and trades, categories, gainers and losers, Token Info, top holders. Coingecko data is the core of the product.
- Angler API: crypto and finance news, tagged with coins (our existing news product, used as an external API).
- Solana: onchain data through RPC (supply, mint and freeze authority). A user can connect a Solana wallet to set the tokens to follow.

Built for the Long Tail hackathon (Coingecko API x Superteam), AI Agents track, 1 to 15 December 2026.

## Hard requirements (from the track rules)

- Coverage is stated: a trade read can be cut (the page limit on a busy pool, the index lag on fresh news). Every pre-news figure states the time window its trades cover. A note never claims more than that window shows.
- Grounded: every figure in a note is traceable to a stored data point. The agent never invents a number. A note with a figure that has no source is a bug.
- Coingecko data is attributed wherever it is shown (https://brand.coingecko.com/resources/attribution-guide).
- The README has: setup steps, `.env.example`, "How Coingecko API is used", "How Solana is used", 2 to 4 screenshots or GIFs.
- A judge must be able to run it from the README. Every feature that needs Angler data also works in demo mode from recorded fixtures in the repo.

## Principles

- KISS, YAGNI, DRY. Build what the demo and the user need, nothing more. No speculative options, no abstractions with one caller.
- No god class, no god function. One module does one thing. A file over about 250 lines is a sign to split it.
- Use the latest stable, secure versions of every tool and library. Check the current version before you add a dependency; do not trust memory.
- No hardcoded data lists, magic numbers, model names or URLs in code. Configuration comes from env through one typed config module.
- Strict TypeScript. No `any`. Validate every external response at the boundary (Coingecko, Angler, RPC, LLM) with a schema.
- Comments only for a reason that the code cannot show. Never narrate code.

## Git and pull requests

- `main` is protected. Work on a branch `<type>/<short-kebab>` and open a pull request.
- Commits and PR titles: Conventional Commits, one line, 72 characters or fewer, describe the effect.
- No `Co-Authored-By`, no "Generated with", no AI footer, no emoji in commits or pull requests.
- One pull request solves one problem, with its code, tests and docs.

## Secrets

- Never commit a secret. `.env` files are ignored; `.env.example` holds fake values only.
- Run `gitleaks git --staged` (or the pre-commit hook) before every commit. A leaked key removes the entry from the hackathon.
- Never print a secret in logs, in a note, or in a PR.

## Tests

Few tests, each able to catch a regression that matters: the grounding check (no figure without a source), the move detector, the schemas of external responses. Run lint, typecheck and tests before you push.
