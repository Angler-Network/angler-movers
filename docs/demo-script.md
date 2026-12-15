# Demo video script

The script of [the demo video](https://youtu.be/BoDPg5jiccY), a video of 3 minutes or less about the live instance, <https://movers.angler.network>. Each shot has its exact URL, what to show and the voice-over.

The video starts with the agent at work on its own: a move that the watcher (`movers watch`) found, with no question from a user. Then it shows a rule-based check that a reader can do again. Then it shows the pre-news trades, one recorded run, the track record and the repository.

The live data changes. Read every figure from the screen when you record, and say those figures. The figures in this script are examples; they were read on 13 and 14 December 2026. The notes below are stored notes, so their figures stay the same. The track record grows each hour, so its figures change.

Before you record:

- Use the dark theme (the default), a 1440 x 900 browser window and a zoom of 100%.
- Open each URL once before you record, so the page is warm.
- Do not show a browser bar with other tabs, bookmarks or an account.

## Shot list

| Time | Shot | URL |
| --- | --- | --- |
| 0:00–0:30 | A move the watcher found on its own: the calls it made and its one-hour check | <https://movers.angler.network/notes/031b6090-3703-4f4c-98dc-388cdd8b446e> |
| 0:30–0:50 | Rule-based check: one Solana transaction under three headlines | <https://movers.angler.network/who-knew/tx/2SQoYXK5RKnFgTNCemNNSMfwxoysaZ8TatFVjU6MnXmdQkUfrjP7qBYgApfyNGxshiX7iuqqwR5rfbScCqKr9X4N> |
| 0:50–1:10 | The PUMP news and the trades before it | <https://movers.angler.network/who-knew/1181117-pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn> |
| 1:10–1:45 | Watch the agent work: one recorded run, step by step | <https://movers.angler.network/run?note=8d86ef00-9df4-470f-a19f-5a7a29a4c8a0> |
| 1:45–2:10 | Track record: held-out backtest next to the live graded notes | <https://movers.angler.network/grades> |
| 2:10–2:25 | Holder concentration with and without the pool | <https://movers.angler.network/notes/4a731ff6-9649-4555-b661-34d2a5fb97ad> |
| 2:25–2:45 | Run it yourself, no key; the MCP server | <https://github.com/Angler-Network/angler-movers> |
| 2:45–3:00 | Close | <https://movers.angler.network/> |

## Shots

### 0:00–0:30 A move the watcher found on its own

URL: <https://movers.angler.network/notes/031b6090-3703-4f4c-98dc-388cdd8b446e>

The watcher found this move in the CoinGecko trending pools, over the detector threshold, with no question from a user. Its recorded run says so: <https://movers.angler.network/run?note=031b6090-3703-4f4c-98dc-388cdd8b446e> shows "The watcher found a move" and "Found in: CoinGecko trending pools". "Starknet" is the name of a Solana token here; the mint line under the name shows its Solana address.

You can also open a move that the watcher found from the home page, if the home page has a link to one. Use the direct URL above when it does not.

Show:

1. The top of the note: the token, the change badge and the line "Detected [time] UTC; note published [time] UTC, [N] s later".
2. The body of the note. Hover one figure to show its source.
3. Open the fold "Data behind the note" (it is closed by default). Show "Data read": each CoinGecko, Solana and Angler call with its route and the time its data covers.
4. The card "One-hour check": one hour later, the agent read the Angler feed again for news about the token.

Voice-over (read the change, the delay and the result of the check from the screen): "Angler Movers is an autonomous Solana research agent. No one asked about this token. The watcher found it in the CoinGecko trending pools: [change] in [window]. [N] seconds later the note was published. Every figure links to the call it came from: CoinGecko onchain routes, Solana RPC, the Angler news API. One hour later the agent checked the news again, and it says what it found: [result of the one-hour check]."

### 0:30–0:50 Rule-based check: one transaction under three headlines

URL: <https://movers.angler.network/who-knew/tx/2SQoYXK5RKnFgTNCemNNSMfwxoysaZ8TatFVjU6MnXmdQkUfrjP7qBYgApfyNGxshiX7iuqqwR5rfbScCqKr9X4N>

You can also open a shared-transaction example from the home page, if the home page has a link to one. Use the direct URL above when it does not.

This check is rule-based. No language model writes it. Say "rule-based check" in the voice-over and show it on screen as a caption.

Show: the line "3 headlines · 1 shared transaction", the transaction with its explorer link, the line "Checked on Solana" with the block time, and the three headlines with their windows. Do not stop on a wallet address.

Voice-over (read the count of headlines from the screen): "We saw the same purchase under three headlines. One Solana transaction. Before trusting the agent's report, we check the transaction id. A rule-based check reads it with Solana getTransaction: the block time is before the first publication, and the transaction succeeded. The page counts the purchase once, not three times."

### 0:50–1:10 The PUMP news and the trades before it

URL: <https://movers.angler.network/who-knew/1181117-pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn>

Show: the top of the note with the headline, the tag and the figures row. Then scroll to the line "Written by fixed rules from the trades, no model.", "Buyers before publication" with the explorer links, and "Data read" with the CoinGecko trades call, its pool and its UTC window.

Voice-over (read the figures from the screen): "Who knew? notes start from a news item. For this PUMP unlock, in the 15 minutes before the article, [N] wallets traded PUMP: buys were [buys] and sells [sells]. Fixed rules write these notes, with no model. Every figure links to the CoinGecko trades it adds up from, and the note says which window those trades cover. It shows buyers before publication; it does not say who they are or why they bought."

### 1:10–1:45 Watch the agent work

URL: <https://movers.angler.network/run?note=8d86ef00-9df4-470f-a19f-5a7a29a4c8a0>

The URL names the note, so the shot does not change when a new note is graded. This run started from a question: a user asked about PUMP on demand. It shows the second way to start the agent, next to the watcher of the first shot.

Show, one step at a time:

1. The tag "Recorded run" and the line "It is not a live replay."
2. Step 1: the agent was asked about PUMP on demand, and the line with the time the note was published.
3. Step 2: "The agent made [N] calls". Open two calls: the CoinGecko token route with its mint, and the trades range route with its pool and its from and to times.
4. Step 3: the stored figures by source. "A check rejects a draft with a number that is not one of them."
5. Step 4: "The language model wrote the note", with "Written by a model (LLM), grounded".
6. Step 5: the grade: the price at the note, one hour later, and each call as hit or miss.

Voice-over (read the counts from the screen): "You can also ask the agent about a token. This is one recorded run, read back from storage. [N] calls, each with its route and inputs. [M] stored figures. The language model may only state those figures; a check rejects any other number. An hour later the agent grades its own calls against CoinGecko candles."

### 1:45–2:10 Track record

URL: <https://movers.angler.network/grades>

Show: the Size tile and the Risk tile, each with "Held-out backtest" next to "Live graded notes", their counts and the line under each rate: its best simple guess and "beats it" or "does not beat it". Then the line "Direction is not published."

Voice-over (read each figure and each "beats it" or "does not beat it" from the screen on the day of recording; the live figures change as notes are graded): "Size calls: [held-out rate] right on [N] held-out moves, and [live rate] on [M] live graded notes. Risk calls: [held-out rate] held out, and [live rate] live. Each rate stands next to its best simple guess, and the page says if the rate beats it or not. On the held-out moves, the direction did not beat its simple guesses, so the agent does not publish a direction."

Say only what the tiles show. Do not say that a call beats its best simple guess when its tile says "does not beat it". On 14 December 2026 at about 10:00 UTC, the live risk rate was under its best simple guess.

### 2:10–2:25 Holder concentration

URL: <https://movers.angler.network/notes/4a731ff6-9649-4555-b661-34d2a5fb97ad>

Show: scroll to "Top holders". The line "Top 10 holders: [share] of supply · [share] without pools and program accounts (exchange and multisig accounts still counted)", the holder with the type "Pool", and the explanation under the list.

Voice-over (read the two shares from the screen): "Top-holder shares usually count the pool as a holder. The agent labels each holder from data: a pool CoinGecko lists, an account a program owns, a burn address, or a wallet. For PENGUIN, the top 10 hold [share]; without the pool, [share]. Exchange and multisig accounts are still counted in that share."

### 2:25–2:45 Run it yourself

URL: <https://github.com/Angler-Network/angler-movers>

Show: the README top block, then a terminal with:

```sh
git clone https://github.com/Angler-Network/angler-movers.git && cd angler-movers && npm ci && npm run demo
```

Voice-over: "The repository runs with Node 24 and no key, from recorded CoinGecko, Angler and Solana data. The same tools are an MCP server, so another agent can call them."

### 2:45–3:00 Close

URL: <https://movers.angler.network/>

Show: the hero "See what traded before the news.", the two lines under it (watched all the time, on demand), then the "Powered by CoinGecko API" line at the foot.

Voice-over: "Angler Movers watches Solana tokens all the time, and any other Solana token with a CoinGecko pool on demand. See what traded before the news. Powered by CoinGecko API."

## Check before you record

- Each URL above answers 200.
- The first note shows "Detected", not "Asked", in the line under the token, and it has the card "One-hour check".
- The shared-transaction page shows "Checked on Solana" and more than one headline.
- The recorded run of PUMP shows step 1 as an asked run ("The agent was asked about a token").
- If a stored note is no longer there, pick another one by the same rule and change its URL here before you record. For the first shot, pick a move note that shows "Detected" and has the card "One-hour check".
