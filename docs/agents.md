# Angler Movers for agents

This page tells an agent, or the person who connects one, how to read the data of Angler Movers. The live site is https://movers.angler.network. The site also serves this summary as plain text at [`/llms.txt`](https://movers.angler.network/llms.txt).

## 1. What the agent answers

- **Who knew?** For each news item about a Solana token, what traded in the token's top pools in the window before publication. The verdict says if the flow was unusual against the period before. The note lists the largest buyers and gives the price change after the news.
- **Why did a token move?** A move note gives the price action, the liquidity and the news, with the cause where the data shows one.
- **Repeat early buyers.** These are wallets that were among the largest buyers before more than one news item. Each has a track record: in how many notes it bought before the news (N), and in how many the price followed (K). It counts what the data holds, not what a wallet knew.
- **Track record.** Each move note states three calls for the next hour. The agent grades each call one hour later against CoinGecko candles.

Every figure is a stored data point with its source. The model writes no number.

## 2. MCP

Two ways to connect:

| Server | Start | Tools |
| --- | --- | --- |
| HTTP, the live data, nothing to install | `https://movers.angler.network/mcp` (Streamable HTTP, stateless) | The tools that read the store: `list_who_knew`, `who_knew` (stored notes only), `list_move_notes`, `get_move_note`, `repeat_early_buyers`. No tool calls an outside service. 60 requests a minute from one address. |
| stdio, from a clone | `npm ci`, then `node /path/to/angler-movers/packages/cli/src/main.ts mcp`. `DEMO_MODE=true` needs no key. | All the tools below. |

Client configuration (Claude Code):

```sh
# The live data over HTTP
claude mcp add --transport http angler-movers https://movers.angler.network/mcp
# Your own copy over stdio
claude mcp add angler-movers-local -e DEMO_MODE=true -- node /path/to/angler-movers/packages/cli/src/main.ts mcp
```

| Tool | Call it to | Input | Key output fields | Cost |
| --- | --- | --- | --- | --- |
| `list_who_knew` | find Who knew events: the strongest, a verdict, a token | `sort` (`strongest`, `newest`), `label`, `token`, `since`, `limit`, `offset` | `notes[].verdict.{label,text,bought,sold,wallets,priceAfterPct,covered}`, `notes[].url`, `total`, `nextOffset` | Store read |
| `who_knew` | read the full note of a news id, or all notes of a token | `query`: news id (digits), symbol or mint | `notes[].verdict`, `notes[].summary`, `notes[].evidence[].source.url`, `notes[].url` | Store read. Over stdio only, a news id with no note is analysed now: about 10 to 20 CoinGecko calls, 10 to 40 s. Over HTTP it answers from the store only. |
| `list_move_notes` | see the move notes already written | none | `notes[].headline`, `notes[].move`, `notes[].url`, `whoKnewResult` | Store read |
| `get_move_note` | read one move note | `id`, `markdown` | `note.draft`, `note.evidence[].source.url`, `note.url` | Store read |
| `repeat_early_buyers` | list the repeat early buyers | `markdown` | `report.buyers[].events[]` | Store read |
| `detect_moves` | find tokens that move now | none | `moves[]` | About 5 CoinGecko calls |
| `explain_token` | write a move note now | `token`, `window`, `markdown` | `note` | About 15 to 25 CoinGecko calls, the language model, 20 to 60 s |
| `get_evidence` | see the facts a note would use | `token`, `window` | `evidence[]` | About 15 to 25 CoinGecko calls |

`list_notes` and `get_note` are older names of `list_move_notes` and `get_move_note`. `early_buyers_active` is experimental.

The web pages also call three routes of their own, which are not part of this API and may change: `/api/agent` (the agent's step log for the home page), `/api/ask/{id}` (the progress of a question asked on `/ask`) and `/api/token-suggest` (the suggestions of the token field). Use the routes below and the MCP tools instead.

## 3. JSON routes

All routes are `GET`, read-only, open to any origin, and read the stored notes only. One address may make 60 requests a minute (`WEB_API_RATE_PER_MIN` on your own instance); after that the answer is HTTP 429 with `Retry-After`. A client or a cache may keep an answer for 60 seconds (`WEB_API_CACHE_SEC`). [`/api/openapi.json`](https://movers.angler.network/api/openapi.json) is the OpenAPI 3.1 schema of every route. Every item has `path` and `url` (its page) and `self` (its JSON). A list has `total` and, when there is more, `nextOffset` and `next`. An error is `{ "error": "<one sentence>", "code": "bad_request" | "not_found" | "rate_limited" }`: branch on `code`, show `error` to a person.

The strongest Who knew events with unusual buying before the news:

```sh
curl -s 'https://movers.angler.network/api/who-knew?sort=strongest&label=unusual-buying&limit=1'
```

```json
{
  "notes": [
    {
      "id": "1202906-GM8EysYT8NRSsoULdeYShbRsUdhoUoiB9EN4eW3YETCH",
      "path": "/who-knew/1202906-GM8EysYT8NRSsoULdeYShbRsUdhoUoiB9EN4eW3YETCH",
      "token": { "symbol": "ETCHY", "mint": "GM8EysYT8NRSsoULdeYShbRsUdhoUoiB9EN4eW3YETCH" },
      "news": { "id": 1202906, "title": "Today's trending meme: ETCHY on Solana surpasses $1.12 million market cap", "publishedAt": "2026-12-07T05:20:14Z" },
      "verdict": {
        "label": "unusual-buying",
        "text": "In the 15 minutes before the article, 9 wallets traded ETCHY: buys were $1.17K and sells $380.40. In the 15 minutes before that, there were no trades. In the hour after, the pool price changed +9.41%.",
        "bought": 1173.95,
        "sold": 380.40,
        "wallets": 9,
        "priceAfterPct": 9.41,
        "covered": true
      },
      "self": "/api/who-knew/1202906-GM8EysYT8NRSsoULdeYShbRsUdhoUoiB9EN4eW3YETCH"
    }
  ],
  "total": 1
}
```

(The example is the recorded demo note, trimmed. The live list holds the notes of the last 30 days.)

| Route | Returns |
| --- | --- |
| `/api/who-knew` | Who knew summaries. Query: `sort`, `label` (`unusual-buying`, `unusual-selling`, `nothing-unusual`, `not-enough-data`), `token` (symbol or mint), `since` (ISO time), `limit` (1 to 100), `offset`. |
| `/api/who-knew/{id}` | One full note: verdict, pool summaries, evidence with sources, buyers, chart and the trades that the figures add up. |
| `/api/moves`, `/api/moves/{id}` | Move notes, newest first, and one note. Query: `limit`, `offset`. |
| `/api/wallets` | The repeat early buyers and the notes the list reads. |
| `/api/wallets/track-record` | The track record of wallets before news: for each wallet, `n` (notes where it was a top net buyer before the publication, with a complete price after), `k` (of those, notes where the pool price rose in the hour after), `rate` (`k / n`, given from `minRateNotes` notes, else `null`), `likelyMarketMaker`, `lastNoteAt`, and `notes[]` with `id`, `symbol`, `mint`, `publishedAt`, `netUsd`, `priceAfterPct`, and the page of each note. Ranked by rate, then by `n`. Likely market makers and bots are left out unless `includeMarketMakers=true`. Query: `includeMarketMakers`, `limit` (1 to 100), `offset`. |
| `/api/wallets/{address}` | The same record for one wallet, with `self`. 404 when no stored note lists the wallet as a top net buyer. |
| `/api/grades` | Each graded call. |

```sh
curl -s 'https://movers.angler.network/api/who-knew?token=JUP&sort=newest&limit=5'
curl -s 'https://movers.angler.network/api/moves?limit=3'
```

Each note page also links its JSON with `<link rel="alternate" type="application/json">`. [`/sitemap.xml`](https://movers.angler.network/sitemap.xml) lists every note page, and [`/robots.txt`](https://movers.angler.network/robots.txt) allows every crawler. [`/api/health`](https://movers.angler.network/api/health) gives the state of the instance: the commit it runs, whether the watchers are running and what each service last did (see [docs/commands.md](commands.md)).

## 4. How to cite

- Quote `verdict.text` as it is. Do not compute a new figure from the numbers: a figure you compute has no source.
- Every figure of a note is an item of `evidence[]`. Its `source.url` is the page a reader opens to check it, and `source.endpoint` is the API route that returned it, without the key.
- Link the page of the note (`url`) next to what you quote.
- Say "buyers before publication" or "repeat early buyers". Never say or suggest insider trading: the data shows trades, not who owns a wallet or why it traded.
- Market and onchain data: "Powered by CoinGecko API". News: Angler.

## 5. Limits

- The verdict compares the window before publication (15 minutes) with the period before it. `covered: false` means that the trade data does not hold the whole window, so the figures cover only part of it.
- `not-enough-data` means the data does not hold both the window and the period before it, so no verdict is given. A note with `verdict: null` has no trade in the window.
- A read can be cut: by the page limit of a busy pool, or by the index lag on fresh news. The note states the range its trades cover.
- The price after is the change of the pool price over the horizon after publication. A note written before the horizon ends says so and is read again later.
- One pool, few days and few events: treat a single note as one data point, not as a pattern.
