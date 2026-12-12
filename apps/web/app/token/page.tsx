import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CoingeckoAttribution } from '@/components/attribution';
import { TokenAvatar } from '@/components/token-avatar';
import { TokenSearch as TokenSearchField } from '@/components/token-search';
import { formatAddress, loadConfig } from '@/src/core';
import { knownTokens, matchQuery } from '@/src/tokens';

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

  return (
    <>
      <h1 className="mb-3 text-section font-semibold">Find a token</h1>
      <TokenSearchField className="mb-4 w-full max-w-sm" />
      {match === undefined ? (
        <p className="mt-1 text-body text-app-muted">Type a symbol or paste a mint address.</p>
      ) : match.kind === 'tokens' && match.tokens.length > 1 ? (
        <>
          <p className="mt-1 text-body text-app-muted">
            More than one token has the symbol {query}. Pick the one you mean by its mint address.
          </p>
          <ul className="mt-3 divide-y divide-app-hairline rounded-card border border-app-hairline bg-app-card">
            {match.tokens.map((token) => (
              <li key={token.mint}>
                <Link
                  href={`/token/${token.mint}`}
                  className="flex min-h-11 items-center gap-3 px-4 py-2 hover:bg-app-chip"
                >
                  <TokenAvatar symbol={token.symbol} />
                  <span className="font-semibold">{token.symbol}</span>
                  <span className="font-mono text-body text-app-muted">
                    {formatAddress(token.mint)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-1 text-body">
          No token named {query} in the notes the agent holds. Paste its mint address to open its
          page: a page for a mint says plainly when there is no news about it.
        </p>
      )}
      <CoingeckoAttribution url={config.attribution.coingeckoUrl} always />
    </>
  );
}
