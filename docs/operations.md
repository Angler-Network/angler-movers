# Operations

Demo data, tests and the deploy. [deploy.md](deploy.md) has the variables, the volume, the memory and the security notes.

## Demo fixtures

Demo mode runs on one recorded set in `packages/core/fixtures`: CoinGecko responses, Angler news pages, Solana RPC facts, the note drafts, and the 5-minute candles that grade the notes. No coin is named in the code: `manifest.json` lists the tokens, and the loaders and the tests read it.

```sh
npm run record-fixtures              # a full new set (replaces the old one if the run ends well)
npm run record-fixtures -- --silent  # add a move with no matching Angler news to the set
npm run record-fixtures -- --whoknew # record the Who knew event
npm run record-fixtures -- --grades  # record the candles of each note's pool: two days before it (the features of the calls) to the end of its hour (the grade)
npm run record-fixtures -- --drafts  # write the note drafts again on the recorded evidence
```

The recorder picks the tokens from live data and never by hand. It needs `ANGLER_API_KEY` and, for the note drafts, `LLM_API_KEY` and `LLM_MODEL`. `--drafts` needs only the language model (`LLM_*`, and `COINGECKO_API_TIER=demo` so that the config loads without a key): it keeps every token and every recorded response and writes only the drafts. A full run replaces the set, so run `--silent`, `--whoknew` and `--grades` after it (`--grades` at least `GRADE_DELAY_SEC` plus `GRADE_SETTLE_SEC` after the notes). `RECORDER_*` in `.env.example` set the counts, the pauses and the retries. Without a CoinGecko key the recorder reads the onchain routes from the public GeckoTerminal API and skips the top holders; `manifest.json` says so in `onchainProvider`.

## Backtest table and models

The three calls of a note come from small models fitted on a table of past moves (`backtest/moves.jsonl`). Two scripts rebuild them. [backtest.md](backtest.md) has the steps, the call budget and the files.

```sh
npm run backtest -- record   # read past moves of Solana pools from CoinGecko (Pro key; stops at BACKTEST_MAX_CALLS)
npm run backtest -- build    # turn the recordings into the table (no call)
npm run backtest -- edges    # print the size edges and the crash size that the train rows suggest
npm run train-backtest       # fit the models and write backtest/model.json and backtest/results.json
```

The agent stops at start when `GRADE_MODEL_FILE` or `GRADE_RESULTS_FILE` is missing or not valid.

## Tests and CI

```sh
npm run lint
npm run typecheck
npm test
```

A test stays only if it can catch a regression that a reader would see, or a wrong number. The layers:

- **Unit** (`npm test`): the grounding check, the move detector, the grader, the Who knew analysis and the repeat buyers, the schemas of external responses.
- **Contract** (`npm test`): `fixtures.contract.test.ts` parses every fixture file with the schema of its directory, so a fixture that drifts from the API fails.
- **Integration** (`npm test`): each `movers` command runs through `run()`, with fake CoinGecko, Angler, Solana, model, Telegram and Discord servers on a local port. No test uses the real network.
- **System** (`npm run test:system`): the built artifact from outside, in demo mode with no key: `npm run demo` as the README runs it, `next start`, each command as a new process, the MCP server over stdio, the Telegram and Discord adapters. Run `npm run build -w apps/web` first.
- **E2E** (`npm run test:e2e`): Chromium on the production build, on a desktop and a phone screen. It follows what a user does, visits every page and state, and runs axe on each page. Run `npm run build -w apps/web` and `npx playwright install chromium` first.
- **Live smoke** (`.github/workflows/live-smoke.yml`): every hour, a GitHub Action loads the live instance (`LIVE_BASE_URL`), checks the main page, one stored note, its data source link and the attribution, and opens an issue if a check fails.

GitHub Actions runs lint, typecheck, tests with coverage, the web build, the system job, the e2e job and gitleaks on every pull request (`.github/workflows/ci.yml`).

## Deploy

GitHub Actions builds the image on every push to `main` and pushes it to `ghcr.io/angler-network/angler-movers` (tags `main` and `sha-<commit>`). `compose.yaml` runs three services from that image on one data volume: `web`, `watch` (`movers watch`) and `whoknew` (`movers whoknew watch`). [docs/deploy.md](deploy.md) has the variables, the volume, the memory, the call budget of the watchers and the security notes.
