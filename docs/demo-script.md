# Demo video script

A script for a video of 2 min 30 s to 2 min 45 s about the live instance, <https://movers.angler.network>. Each shot has its exact URL, what to show and the voice-over. All figures come from the live pages; they were read on 13 December 2026 at about 22:50 UTC.

The live data changes. The Who knew note, the recorded run and the holder note below are stored notes, so their figures stay the same. The track record grows each hour: read its figures from the screen when you record, and say those.

Before you record:

- Use the dark theme (the default), a 1440 x 900 browser window and a zoom of 100%.
- Open each URL once before you record, so the page is warm.
- Do not show a browser bar with other tabs, bookmarks or an account.

## Shot list

| Time | Shot | URL |
| --- | --- | --- |
| 0:00–0:10 | The PUMP news and the trades before it | <https://movers.angler.network/who-knew/1181117-pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn> |
| 0:10–0:25 | The home page: what the agent watches, the agent at work | <https://movers.angler.network/> |
| 0:25–0:45 | The same PUMP note: the buyers, the coverage, the data read | <https://movers.angler.network/who-knew/1181117-pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn> |
| 0:45–1:30 | Watch the agent work: one recorded run, step by step | <https://movers.angler.network/run?note=8d86ef00-9df4-470f-a19f-5a7a29a4c8a0> |
| 1:30–1:55 | Track record: held-out backtest next to the live graded notes | <https://movers.angler.network/grades> |
| 1:55–2:15 | Holder concentration with and without the pool | <https://movers.angler.network/notes/4a731ff6-9649-4555-b661-34d2a5fb97ad> |
| 2:15–2:30 | Run it yourself, no key | <https://github.com/Angler-Network/angler-movers> |
| 2:30–2:40 | Close | <https://movers.angler.network/> |

## Shots

### 0:00–0:10 The PUMP news and the trades before it

URL: <https://movers.angler.network/who-knew/1181117-pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn>

Show: the top of the note. The headline "Pump unlocks 6.88B PUMP (about $15.8M, 0.69% of max supply) on 2026-12-11 UTC", the tag "Unusual buying before" and the figures row.

Voice-over: "On 5 December at 09:00 UTC, DefiLlama published a PUMP unlock. In the 15 minutes before the article, 45 wallets traded PUMP: buys were $11.52K and sells $373.95. In the 15 minutes before that, buys were $1.23K and sells $9.71K."

### 0:10–0:25 The home page

URL: <https://movers.angler.network/>

Show: the hero "See what traded before the news.", the two lines under it (watched all the time, on demand), then "The agent now" with its steps.

Voice-over: "Angler Movers is an autonomous Solana research agent. It watches moves, investigates the onchain trades around them and checks its own calls against CoinGecko data. It watches about 20 tokens all the time, and any other Solana token with a CoinGecko pool on demand."

### 0:25–0:45 The PUMP note, further down

URL: <https://movers.angler.network/who-knew/1181117-pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn>

Show: scroll slowly. The line "Written by fixed rules from the trades, no model.", the flow chart around the news, "Buyers before publication" with the explorer links and the "Likely bot" tags, then "Data read" with the CoinGecko trades call, its pool and its UTC window. Hover one figure to show its source.

Voice-over: "Who knew? notes are written by fixed rules, with no model. Every figure links to the CoinGecko trades it adds up from, and the note says which window those trades cover. It shows buyers before publication; it does not say who they are or why they bought."

### 0:45–1:30 Watch the agent work

URL: <https://movers.angler.network/run?note=8d86ef00-9df4-470f-a19f-5a7a29a4c8a0>

The URL names the note, so the shot does not change when a new note is graded. Without `?note=`, `/run` picks the graded note with the largest market cap; on 13 December that was this PUMP note.

Show, one step at a time:

1. The tag "Recorded run" and the line "It is not a live replay."
2. Step 1: the agent was asked about PUMP on demand at 18:58:32 UTC (+5.11% over 24 h), and the line "note published 18:58:51 UTC, 19 s later".
3. Step 2: "The agent made 13 calls". Open two calls: the CoinGecko token route with its mint, and the trades range route with its pool and its from and to times.
4. Step 3: the stored figures by source: 36 from CoinGecko, 3 from Solana, 2 from Angler, 8 from the track record. "A check rejects a draft with a number that is not one of them."
5. Step 4: "The language model wrote the note", with "Written by a model (LLM), grounded".
6. Step 5: "The note was graded 13 Dec 2026, 20:05:31 UTC": the price at the note $0.002443, one hour later $0.002439, change −0.15%, and each call as hit or miss.

Voice-over: "This is one recorded run of the move agent, read back from storage. Thirteen calls, each with its route and inputs. Forty-nine stored figures. The language model may only state those figures; a check rejects any other number. An hour later the agent grades its own calls against CoinGecko candles."

### 1:30–1:55 Track record

URL: <https://movers.angler.network/grades>

Show: the Size tile and the Risk tile, each with "Held-out backtest" next to "Live graded notes" and their counts, then the line "Direction is not published."

Voice-over (read each figure from the screen on the day of recording; the live figures change as notes are graded): "Size calls: [held-out rate] right on [N] held-out moves, and [live rate] on [M] live graded notes. Risk calls: [held-out rate] held out, and [live rate] live. Each rate stands next to its best simple guess, and the page says which one is above it. The direction model did not beat the simple guesses, so the agent does not publish a direction."

### 1:55–2:15 Holder concentration

URL: <https://movers.angler.network/notes/4a731ff6-9649-4555-b661-34d2a5fb97ad>

Show: scroll to "Top holders". The line "Top 10 holders: 38.15% of supply · 31.02% without pools and program accounts (exchange and multisig accounts still counted)", holder 3 with the type "Pool" (7.13%), and the explanation under the list.

Voice-over: "Top-holder shares usually count the pool as a holder. The agent labels each holder from data: a pool CoinGecko lists, an account a program owns, a burn address, or a wallet. For PENGUIN, the top 10 hold 38.15%; without the pool, 31.02%."

### 2:15–2:30 Run it yourself

URL: <https://github.com/Angler-Network/angler-movers>

Show: the README top block, then a terminal with:

```sh
git clone https://github.com/Angler-Network/angler-movers.git && cd angler-movers && npm ci && npm run demo
```

Voice-over: "The repository runs with Node 24 and no key, from recorded CoinGecko, Angler and Solana data."

### 2:30–2:40 Close

URL: <https://movers.angler.network/>

Show: the home page, then the "Powered by CoinGecko API" line at the foot.

Voice-over: "Angler Movers: see what traded before the news. Powered by CoinGecko API."

## Check before you record

- Each URL above answers 200 and shows the figures this script quotes.
- The recorded run shows step 1 as an asked run ("The agent was asked about a token").
- If a stored note is no longer there, pick another one by the same rule and change its URL and figures here before you record.
