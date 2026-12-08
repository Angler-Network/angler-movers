# Demo script

A script for the demo video. The video is 2 minutes 55 seconds long, under the 3-minute limit. The lead records it.

The script shows a real move in live mode. It names no token. The detector picks the token on the day. Write `<symbol>` for the token that the detector prints.

## Before you record

Do these steps once. Do not show them in the video.

1. Set up `.env` for live mode: `DEMO_MODE=false`, `COINGECKO_API_KEY`, `LLM_API_KEY`, `LLM_MODEL`, `ANGLER_API_KEY`, `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`. Never show `.env` on screen. Never show a key.
2. Lower `MOVE_THRESHOLD_PCT` in `.env` if the market is quiet, so that the detector finds a move.
3. Build the web view and start it in a second terminal. It reads the `.env` in the repository root, so it runs in live mode too. Note its process ID. Stop it by that ID when you finish.
   ```sh
   npm run build -w apps/web
   npm run start -w apps/web
   ```
4. Register the MCP server in the client that you record (Claude Code or Claude Desktop). Use the live variables. See "MCP server" in the README. Check that the client lists eight tools.
5. Open Telegram on the chat that receives the notes. Make the chat empty or show only the new note.
6. Open `http://localhost:3000` in the browser. Set the browser zoom to 125 percent so that the links are easy to see.
7. Make the terminal font large (at least 18 pt). Clear the screen.

Rehearse with `explain`, not with `watch`. The `watch` command marks a move as reported. The same move does not come back on the next run. If you used it by mistake, delete `data/detector-seen.json` (in `MOVERS_DATA_DIR`) and the stored notes you do not want in the video.

## Shot list

| Time | Length | Screen | Commands | Voice |
| --- | --- | --- | --- | --- |
| 0:00 to 0:15 | 15 s | Title card: "Angler Movers". Then the web list page. | none | "A Solana token jumps. You ask why. Today you open five tabs. Angler Movers writes one short note. Every number in it links to the data behind it." |
| 0:15 to 0:50 | 35 s | Terminal. | `npm run movers -- watch --once` | "This is live mode. The agent reads the Solana movers and the trending pools from the CoinGecko API. It finds a token over the threshold. It collects the price action, the liquidity, the onchain facts and the news. Then it writes the note. Here is the move: `<symbol>`." |
| 0:50 to 1:30 | 40 s | Browser: `http://localhost:3000`, open the new note. Click each link in turn. | none | "The note has one sentence for each fact. Click the price. It opens the CoinGecko page. Click the liquidity. It opens the pool page. Click the news. It opens the article, from the Angler API. Click the mint authority. It opens the Solana token page. The table at the foot lists all the data behind the note." |
| 1:30 to 1:50 | 20 s | Terminal. | `npx vitest run packages/core/src/note/grounding.test.ts` | "The agent cannot invent a number. The model writes a placeholder, not a figure. A check rejects any note with a number that has no source. This is the test for that check." |
| 1:50 to 2:10 | 20 s | Telegram: the note that `watch` posted. Click one figure. | none (the `watch` command in the 0:15 shot posted the note) | "The same note arrived in Telegram. Each figure is still a link. The note ends with the line Powered by CoinGecko API." |
| 2:10 to 2:35 | 25 s | MCP client (Claude Code or Claude Desktop). Show the tool list. Then type the prompt. | In the client: `/mcp`, then the prompt: `Why did <symbol> move?` | "The agent also works as an MCP server. It has eight tools: detect moves, explain a token, the evidence, the notes, and the Who knew tools. Ask a client why `<symbol>` moved. The client calls `explain_token`. It returns the same grounded note." |
| 2:35 to 2:55 | 20 s | Web view foot: the line "Powered by CoinGecko API". Then the "Follow a wallet" field. Then the README top. | none | "Every place that shows CoinGecko data shows the attribution. You can also paste a Solana wallet. The agent follows the coins in it. Nothing is signed. Angler Movers: every claim, with its source." |

The times add up to 2 minutes 55 seconds. Speak at a calm pace. Each voice line has at most 2 words for each second.

## What can go wrong

- **The detector finds no move.** Lower `MOVE_THRESHOLD_PCT`, delete `data/detector-seen.json`, and run `npm run movers -- watch --once` again. If the market is still quiet, choose a token from the CoinGecko Solana gainers page and run `npm run movers -- explain <symbol>`. Then run `npm run movers -- post <note-id> --to telegram` for the Telegram shot. Read the note id from `npm run movers -- notes`.
- **A note has no news.** The `ANGLER_API_KEY` is missing, or Angler has no story for the token. Choose another move.
- **The holder figure is missing.** The CoinGecko top holders route needs a paid plan. A note without it is correct. Do not mention holders in the voice.
- **No key, or no network.** Record in demo mode: set `DEMO_MODE=true`. Say "recorded data" in the voice. List the recorded tokens with `ls packages/core/fixtures/coingecko/search`, and run `npm run movers -- explain <symbol>` for one of them. `watch` does not work well in demo mode, because it skips every move that has no recorded data.
- **A secret shows on screen.** Stop the recording. Rotate that key. Record again.

## After you record

- Stop the web view by its process ID.
- Check the video frame by frame at the places where a terminal, a browser tab or the MCP client shows configuration. No key, no private host name and no `.env` value may show.
