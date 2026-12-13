# Screenshots

The [README](../README.md) shows three of these pictures. This page has all of them, with what each one shows.

All four screenshots are of the live instance (<https://movers.angler.network>), taken on 13 December 2026 with Playwright at the current `main`, in the dark theme (the default). The live data changes, so the site shows other notes and figures now.

## Home page

The home page on a 1440 px screen. The status line says when the agent last checked and how many tokens, pools and news items it watches. The hero asks "Who knew?" and takes a symbol or a mint to explain. "Moving now" is a table of the tokens that moved, one row per token with its price, 24 h change, the move, 24 h volume, a 7 day line and what the data shows next to the move, in tabs (most traded, gainers, losers, newest); "Before the news" on the right is the strongest Who knew note of the last days. A ticker of the watched tokens runs along the foot.

![The home page of the live instance: the hero with the question field, the Moving now table and the strongest Who knew note of the last days](screenshots/home.png)

## Main flow

An animation of the main flow on the live instance: a token moves, its note links every figure to its source, and the Who knew list shows what traded before each news item.

<img src="demo/movers-demo.webp" width="600" alt="An animation of the live instance: the Moving now table on the home page, the Note button of a moving token, the note with a source link on each figure, then the Who knew list with the buying and selling before each news item">

## Who knew note

A whole Who knew note about PUMP on a 1280 px screen: the news item, "Whole window covered", the verdict "Unusual buying before" with its sentence and the figures it rests on (bought, sold, wallets, bought before that, price after), the price before and after the publication, the chart of the USD bought and sold in each minute around the news, the buyers before publication with their explorer links, the line that says what the trade data covers and what it does not show, the closed groups (why the news is linked to the token, the other pools, every sentence with its source, every figure), and "Powered by CoinGecko API". Each figure opens the transactions that add up to it and the CoinGecko API call that returned them.

![A whole Who knew note about PUMP on the live instance: the verdict, the figures, the price around the publication, the flow chart, the buyers before publication and the CoinGecko attribution](screenshots/whoknew-note.png)

## Who knew list

The Who knew list on a 1280 px screen: the order and filter controls, then one row per news item, in the anatomy of a news feed: the token, a tag when the flow before the news was unusual, the source and the age, the headline, the USD bought and sold with the wallets and the window the trades cover, and the price change after. The column on the right counts the news items with a note and how the trades before them read (unusual buying, unusual selling, nothing unusual, too little data).

![The Who knew list on the live instance: one row per news item with the flow before it and the price change after, and the counts of the verdicts on the right](screenshots/whoknew-list.png)

## Home page on a phone

The home page on a 390 px phone screen: the same status line, hero and question field, then "Before the news" with the strongest Who knew note; the Moving now table follows further down.

![The home page of the live instance on a phone: the status line, the hero with the question field, the strongest Who knew note, the ticker tape and the tab bar](screenshots/home-phone.png)

## Move note

A move note has no picture here. `npm run movers -- explain PUMP` prints one, and the "Read the note" link of a move card opens it in the web view.
