import { loadConfig, withoutTrailingSlash } from '@/src/core.ts';
import { baseOf } from '@/src/lib/api/api.ts';

export const dynamic = 'force-dynamic';

/**
 * The entry point for a language model or an agent, in the llms.txt format (llmstxt.org): what the
 * site holds, the one wording rule, and where the data is, as Markdown in plain text.
 */
export function GET(request: Request): Response {
  const config = loadConfig();
  const base = withoutTrailingSlash(baseOf(request, config));
  const text = `# Angler Movers

> An agent that explains why a Solana token moved. For each news item about a Solana token it reads the trades in the token's top pools before publication (CoinGecko onchain trades), says whether the flow was unusual against the period before, lists the largest buyers, and gives the price change after. Every figure is a stored data point with its source.

Wording rule: the notes describe "buyers before publication" and "repeat early buyers". They state what the data shows, the window it covers and its limits. They never say why anyone traded, and never accuse anyone of insider trading. Quote the verdict text of a note; do not compute a new figure from it.

## Data

- [Who knew notes, strongest first](${base}/api/who-knew?sort=strongest): verdict (label, text, bought, sold, wallets, price after, coverage), news and page of each note. Filters: label, token, since, limit, offset.
- [One Who knew note](${base}/api/who-knew/{id}): every figure with its source, buyers, chart and trades.
- [Move notes](${base}/api/moves): why a token moved, newest first.
- [Repeat early buyers](${base}/api/wallets): wallets among the largest buyers before more than one news item.
- [Track record before news](${base}/api/wallets/track-record): for each wallet, in how many notes it bought before the news (n) and in how many the price followed (k). Likely market makers are left out unless includeMarketMakers=true. One wallet: /api/wallets/{address}.
- [Track record](${base}/api/grades): each graded call of a move note.
- [OpenAPI 3.1](${base}/api/openapi.json): the schema of every route.
- [Sitemap](${base}/sitemap.xml): every note page.

All routes are read-only, read the stored notes only and allow ${config.webApi.ratePerMin} requests a minute from one address.

## Docs

- [Guide for agents](${config.agentsDocsUrl}): MCP tools, JSON routes with examples, how to cite, limits.
- MCP over HTTP, read-only, the live data: ${base}/mcp (Streamable HTTP). Claude Code: \`claude mcp add --transport http angler-movers ${base}/mcp\`. Tools: list_who_knew, who_knew, list_move_notes, get_move_note, repeat_early_buyers.
- MCP over stdio from a clone: \`node packages/cli/src/main.ts mcp\` (DEMO_MODE=true needs no key).

## Attribution

Market and onchain data: Powered by CoinGecko API (${config.attribution.coingeckoUrl}). News: Angler.
`;
  return new Response(text, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': `public, max-age=${config.webApi.cacheSec}`,
      'Access-Control-Allow-Origin': '*',
    },
  });
}
