import Link from 'next/link';
import { TokenAvatar } from '@/components/token-avatar';
import { formatAddress } from '@/src/core';

export interface TokenRow {
  mint: string;
  symbol: string;
  name?: string | undefined;
  /** Market cap rank on CoinGecko. */
  rank?: number | null | undefined;
  image?: string | undefined;
}

/** Tokens a visitor can pick from: the picture, the symbol, the name, the rank and the short mint. Each row is a link to the token page. */
export function TokenRows({ tokens }: { tokens: readonly TokenRow[] }) {
  return (
    <ul className="mt-3 divide-y divide-app-hairline rounded-card border border-app-hairline bg-app-card shadow-card">
      {tokens.map((token) => (
        <li key={token.mint}>
          <Link
            href={`/token/${token.mint}`}
            className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-2 hover:bg-app-chip"
          >
            <TokenAvatar symbol={token.symbol} image={token.image} />
            <span className="font-semibold">{token.symbol}</span>
            {token.name && token.name !== token.symbol && (
              <span className="text-body text-app-muted">{token.name}</span>
            )}
            {typeof token.rank === 'number' && (
              <span className="text-label text-app-faint">Rank {token.rank}</span>
            )}
            <span className="font-mono text-body text-app-muted sm:ml-auto">
              {formatAddress(token.mint)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
