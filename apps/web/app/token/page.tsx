import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { TokenRows } from '@/components/home/token-rows.tsx';
import { TokenSearch as TokenSearchField } from '@/components/home/token-search.tsx';
import { CoingeckoAttribution } from '@/components/note/sources/attribution.tsx';
import { loadConfig } from '@/src/core.ts';
import { resolveSymbol } from '@/src/markets/token-resolve.ts';
import { knownTokens, matchQuery } from '@/src/markets/tokens.ts';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Token' };

/** Where the header field lands: a mint or a symbol of one token opens its page; anything else is answered here. */
export default async function TokenSearch({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const raw = (await searchParams).q;
  const query = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? '';
  const config = loadConfig();
  const match = query === '' ? undefined : matchQuery(await knownTokens(config), query);
  if (match?.kind === 'mint') redirect(`/token/${match.mint}`);
  if (match?.kind === 'tokens' && match.tokens.length === 1 && match.tokens[0]) {
    redirect(`/token/${match.tokens[0].mint}`);
  }
  const noNote = match?.kind === 'tokens' && match.tokens.length === 0;
  const found = noNote ? await resolveSymbol(config, query) : undefined;
  if (found?.kind === 'one') redirect(`/token/${found.coin.mint}`);
  const symbol = query.toUpperCase();

  return (
    <>
      <h1 className="mb-3 text-section font-semibold">Find a token</h1>
      <TokenSearchField className="mb-4 w-full max-w-sm" />
      {match === undefined ? (
        <p className="mt-1 text-body text-app-muted">Type a symbol or paste a mint address.</p>
      ) : match.kind === 'tokens' && match.tokens.length > 1 ? (
        <>
          <p className="mt-1 text-body text-app-muted">
            More than one token has the symbol {query}. Pick the one you mean.
          </p>
          <TokenRows tokens={match.tokens} />
        </>
      ) : found?.kind === 'many' ? (
        <>
          <p className="mt-1 text-body text-app-muted">
            CoinGecko lists more than one Solana token named {symbol}. Pick the one you mean.
          </p>
          <TokenRows tokens={found.coins} />
        </>
      ) : found?.kind === 'none' ? (
        <>
          <p className="mt-1 text-body">No Solana token named {symbol} on CoinGecko.</p>
          {found.near.length > 0 ? (
            <>
              <p className="mt-2 text-body text-app-muted">Close matches:</p>
              <TokenRows tokens={found.near} />
            </>
          ) : (
            <p className="mt-1 text-body text-app-muted">CoinGecko has no close match either.</p>
          )}
        </>
      ) : (
        found?.kind === 'unavailable' && <p className="mt-1 text-body">{found.text}</p>
      )}
      <CoingeckoAttribution url={config.attribution.coingeckoUrl} always />
    </>
  );
}
