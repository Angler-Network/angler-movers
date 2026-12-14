# Screenshots

The [README](../README.md) shows three of these pictures. This page has all of them, with what each one shows.

All four screenshots are of the live instance (<https://movers.angler.network>), taken on 13 December 2026 with Playwright at the current `main`, in the dark theme (the default). The live data changes, so the site shows other notes and figures now.

## Home page

The first screen of the home page on a 1440 px screen. The status line says when the agent last checked and how many tokens, pools and news items it watches. The hero says "See what traded before the news.", what the agent watches all the time and what it reads on demand, and takes a symbol or a mint to explain. "The agent now" shows the run in progress, step by step, with a link to a whole recorded run. Further down, "Moving now" is a table of the tokens that moved and "Before the news" is the strongest Who knew note of the last days. A ticker of the watched tokens runs along the foot.

![The first screen of the home page of the live instance: the hero with the question field and the agent at work](screenshots/home.png)

## Main flow

An animation of the main flow on the live instance: a token moves, its note links every figure to its source, and the Who knew list shows what traded before each news item. It was recorded on 13 December 2026 at 1200 px and is stored at 960 px wide to keep the file small.

<img src="demo/movers-demo.webp" width="600" alt="An animation of the live instance: the Moving now table on the home page, the Note button of a moving token, the note with a source link on each figure, then the Who knew list with the buying and selling before each news item">

## Who knew note

The top of a Who knew note about PUMP on a 1280 px screen: the news item, "Whole window covered", the line "Written by fixed rules from the trades, no model.", the verdict "Unusual buying before" with its sentence and the figures it rests on (bought, sold, wallets, bought before that, price after), the price before and after the publication and the start of the chart of the USD bought and sold in each minute around the news. Further down the note has the buyers before publication with their explorer links, the line that says what the trade data covers, the data each figure was read from, and "Powered by CoinGecko API". Each figure opens the transactions that add up to it and the CoinGecko API call that returned them.

![The top of a Who knew note about PUMP on the live instance: the verdict, the figures, the price around the publication and the flow chart](screenshots/whoknew-note.png)

## Who knew list

The Who knew list on a 1280 px screen: the order and filter controls, then one row per news item, in the anatomy of a news feed: the token, a tag when the flow before the news was unusual, the source and the age, the headline, the USD bought and sold with the wallets and the window the trades cover, and the price change after. The column on the right counts the news items with a note and how the trades before them read (unusual buying, unusual selling, nothing unusual, too little data).

![The Who knew list on the live instance: one row per news item with the flow before it and the price change after, and the counts of the verdicts on the right](screenshots/whoknew-list.png)

## Home page on a phone

The home page on a 390 px phone screen: the same status line, hero and question field, and the start of "The agent now" above the ticker; the Moving now table and "Before the news" follow further down.

![The home page of the live instance on a phone: the status line, the hero with the question field, the start of the agent panel, the ticker tape and the tab bar](screenshots/home-phone.png)

## Move note

A move note has no picture here. `npm run movers -- explain PUMP` prints one, and the "Read the note" link of a move card opens it in the web view. [Watch the agent work](https://movers.angler.network/run) shows one move note with every call the agent made for it.
