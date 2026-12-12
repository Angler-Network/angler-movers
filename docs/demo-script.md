# Demo script

A script for the demo video. It is 2 minutes 55 seconds long, under the 3-minute limit. The lead records it.

The web part runs on the live site, <https://movers.angler.network>. The command line part and the MCP part run in demo mode, on the data recorded in this repository: no key and no `.env` are needed, so no secret can show on screen.

The figures below were read from the live pages at 06:00 UTC on 9 December 2026. The live data and the build change: the home page may lead with another note than HUMA. The commit of the live build is in `/api/health`. Read each page again before you record, and change the figures in the voice lines to match what you see. The click path stays the same.

## Before you record

Do these steps once. Do not show them in the video.

1. Check `https://movers.angler.network/api/health`. It must show `"status":"ok"` and the commit of `main`.
2. Open these tabs, in this order, with the browser zoom at 125 percent:
   1. <https://movers.angler.network/>
   2. <https://movers.angler.network/who-knew/1242397-HUMA1821qVDKta3u2ovmfDQeW2fSQouSKE8fkF44wvGw> (the HUMA note; use it if the home page no longer leads with HUMA)
   3. <https://movers.angler.network/who-knew/buyers>
   4. <https://movers.angler.network/grades>
3. Clone the repository, and run `nvm use` and `npm ci`. You need Node.js 26. Open a terminal in the repository, with a font of at least 18 pt. Clear the screen.
4. Register the MCP server in the client that you record (Claude Code or Claude Desktop), in demo mode. Use the absolute path of the repository. Check that the client lists eight tools.
   ```sh
   claude mcp add angler-movers -e DEMO_MODE=true -- node /path/to/angler-movers/packages/cli/src/main.ts mcp
   ```
5. For the move note step, see "The move note" below. It needs the live language model gateway or the demo build.
6. Run `rm -rf data` in the repository, so that the stored notes of an earlier run do not show.

## Shot list

| Time | Length | Screen | Click path or command | Voice |
| --- | --- | --- | --- | --- |
| 0:00 to 0:15 | 15 s | Tab 1: the home page. | Show the page. Point at the Who knew card: "HUMA", "1 buyer before publication", "Whole window covered". | "A news item about a Solana token comes out. Who bought before it? The agent reads the trades before publication, and says what it found and what it cannot show." |
| 0:15 to 1:00 | 45 s | Tab 1, then the HUMA note. | Click the HUMA card. On the note: point at "Published 15:10 UTC, 8 Dec 2026" and at the "Whole window covered" label. Point at the pool card: "before the news, 14:55 to 15:10 UTC", "Bought $541.24 in 1 trade", "Sold $675.40 in 5 trades", "Wallets 2". Click the wallet `2J84…oVJQ`: the Solscan page opens. Go back. Click the transaction `42CZ…2NaX`. Go back. Point at "Price after the news": `$0.005327` to `$0.005304`, `-0.43%`. Scroll to the end of "The note, with its sources" and point at the line "It does not show who owns the wallets". | "The news came out at 15:10 UTC on 8 December. The trades cover the whole 15 minutes before it: 541 dollars bought, 675 dollars sold, by 2 wallets. One wallet is a buyer before publication. Each wallet and transaction links to an explorer. After the news the price went from 0.005327 to 0.005304, down 0.43 percent. The note does not say who owns the wallet, or why it bought." |
| 1:00 to 1:15 | 15 s | Tab 3: repeat early buyers. | Click "Repeat early buyers" on the Who knew page, or open tab 3. Point at "7 notes read; 6 of the 7 listed hold the whole window" and at the line "No wallet is among the largest buyers before the publication of two news items in the notes read." | "The agent keeps a list of repeat early buyers: wallets among the largest buyers before more than one news item. Today the notes hold none, and the page says so." |
| 1:15 to 1:35 | 20 s | Tab 4: the track record. | Point at "Held-out test", the baselines and the sample size. Point at the size and risk cards, then at the direction card: "Never stated". | "Each note makes three calls. Size and risk are graded on every note, and count only above their baselines. The direction is stated only when the model is strong. On held-out moves it never was: notes say direction unclear." |
| 1:35 to 2:00 | 25 s | The move note. | See "The move note" below. At the end of the note, point at the section "Calls for the next hour": "Size", "Risk" and "Direction: unclear". | "For a move, the agent reads the price, the liquidity, the trades and the news, and writes a short note. Each figure links to its data or article. A check rejects a figure with no stored source. The note ends with calls for the next hour: direction unclear." |
| 2:00 to 2:30 | 30 s | Terminal, in the repository. | Run `npm run demo`. Point at the first line (the ETCHY note) and at the last line "Powered by CoinGecko API". Run `npm run movers -- explain QI`. Point at the headline `-34.69%` and at the line about the news item. Run `npm run movers -- whoknew buyers`. | "The command line runs on recorded data. A Who knew note: the buys and sells in the 15 minutes before the news, the buyers it lists, the price after, and the line that says the trade data covers the whole window. A move note for QI: down 34.69 percent, and the news gives no reason. The recorded set has no repeat early buyer." |
| 2:30 to 2:50 | 20 s | The MCP client (Claude Code or Claude Desktop). | Type `/mcp` and show the eight tools. Type the prompt `Who knew before the news about ETCHY?`. The client calls `who_knew`. Point at the answer. | "It is also an MCP server, with eight tools. Ask a client who knew before the news about ETCHY. It calls `who_knew` and returns the same note, with the same links." |
| 2:50 to 2:55 | 5 s | Tab 1, the page foot. | Scroll to "Powered by CoinGecko API". | "Every claim, with its source. Powered by CoinGecko API." |

The times add up to 2 minutes 55 seconds. Speak at a calm pace. Each voice line has at most 2 words for each second.

## The move note

The live site has no move note of the current version at the time of writing: its language model gateway is down (the token expired). The home page shows the "Moving now" cards with the figures from CoinGecko, "Summary pending" in place of the paragraph, and a status line that names the paused part. Use one of the two click paths.

**Needs the live gateway; until then use the demo build.**

- **Live path (when the gateway works).** In tab 1, under "Moving now", click the first card. On the note: click one figure, and the CoinGecko page opens. Click one source chip. Scroll to the table "Data behind the note". Say the voice line. Do not use this path unless a card shows under "Moving now" and the note has the current wording.
- **Demo build path (now).** Run these steps before the video, and show only the browser in the video. Stop the server by its process ID after the take.
  1. `npm run build -w apps/web`
  2. `npm run movers -- explain QI` (the note is stored in `data/`; `explain PUMP` is the silent move)
  3. `npm run start -w apps/web`, and note its process ID.
  4. Open <http://localhost:3000>. The "Demo data" label shows on each card. Click the QI card. Click one figure, then one source chip. Scroll to "Data behind the note".
  5. In the voice, add "This is recorded demo data."

## What can go wrong

- **A note states a direction.** The model file may have a threshold now. Read the "Direction" line of the note and the direction card of `/grades` again, and say what they say. Do not say that the direction is never stated.
- **The home page does not lead with HUMA.** The lead is the strongest note flagged unusual in the last `WHOKNEW_LEAD_HOURS` hours, else the newest note that lists a buyer. Open the HUMA note by its link (tab 2), or choose a card that says "1 buyer before publication", and read its figures again.
- **The live data changed.** Read the figures on the pages again, and change the figures in the voice lines. Do not say a figure that you do not see on the screen.
- **A page shows "Partial data" or "No trades in the window".**  Say it. A note must state what its window covers. Do not say that the data is complete.
- **The repeat early buyers page lists a wallet.** Say how many news items it was among the largest buyers before, and click the transaction link. Use the wording "repeat early buyer", never a claim about the owner.
- **The MCP client lists no tools.** Check the absolute path in the registration, and that `npm ci` ran. The server does not read `.env`.
- **A secret shows on screen.** Stop the recording. Rotate that key. Record again. The demo mode steps use no key.

## After you record

- Stop any server you started, by its process ID. Remove `data/`.
- Check the video frame by frame at the places where a terminal, a browser tab or the MCP client shows configuration. No key, no private host name and no path outside the repository may show.
