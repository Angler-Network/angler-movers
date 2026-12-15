import { Newspaper } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MovingTable } from '@/components/home/moving-table.tsx';
import { BackLink } from '@/components/layout/back-link.tsx';
import { StateFrame } from '@/components/layout/state-frame.tsx';
import { CoingeckoAttribution } from '@/components/note/sources/attribution.tsx';
import { AttributionLine } from '@/components/note/sources/attribution-line.tsx';
import { CopyButton } from '@/components/ui/copy-button.tsx';
import { ExternalAnchor } from '@/components/ui/external-link.tsx';
import { TokenAvatar } from '@/components/ui/token/token-avatar.tsx';
import { WhoKnewRows } from '@/components/who-knew/who-knew-rows.tsx';
import { base58Address, formatAddress, loadConfig } from '@/src/core.ts';
import { keptNow } from '@/src/lib/cache/kept.ts';
import { listMoving } from '@/src/markets/moving.ts';
import { noNoteAnswer } from '@/src/markets/tokens.ts';
import { listNotes } from '@/src/notes/notes.ts';
import { coingeckoAttribution } from '@/src/notes/view/attribution.ts';
import { listWhoKnew } from '@/src/who-knew/who-knew.ts';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ mint: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Token ${formatAddress((await params).mint)}` };
}

const sameName = (name: string, symbol: string) =>
  name.trim().toLowerCase() === symbol.toLowerCase();

/** What the agent holds about one token: its Who knew events and its current move. */
export default async function TokenPage({ params }: Props) {
  const { mint } = await params;
  if (!base58Address.safeParse(mint).success) notFound();
  const config = loadConfig();
  const [events, moves] = await Promise.all([listWhoKnew(config), listNotes(config)]);
  const mine = events.filter((note) => note.token.mint === mint);
  const moving = (await listMoving(config, moves)).filter((item) => item.move.token.mint === mint);
  const known = mine[0]?.token ?? moving[0]?.move.token;
  // The reason a token has no note is read from CoinGecko and the Angler feed: the page shows it from the kept copy and never waits for the read.
  const answer =
    mine.length === 0
      ? keptNow(`no-note:${mint}`, config.webMarket.cacheSec, () => noNoteAnswer(config, mint))
      : undefined;
  const identity = known ?? answer?.identity;
  const symbol = identity?.symbol ?? 'Token';
  const { explorerUrl, explorerAccountPath } = config.solana;
  const attribution = coingeckoAttribution(config);

  return (
    <>
      <BackLink href="/who-knew">All Who knew notes</BackLink>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <TokenAvatar symbol={symbol} image={mine[0]?.token.image} size="detail" />
        <h1 className="text-section font-semibold">{symbol}</h1>
        {identity && 'name' in identity && identity.name && !sameName(identity.name, symbol) && (
          <span className="text-body text-app-muted">{identity.name}</span>
        )}
        <span className="inline-flex items-center">
          <ExternalAnchor
            href={`${explorerUrl}${explorerAccountPath}${mint}`}
            title={mint}
            className="font-mono text-body text-app-muted underline"
          >
            {formatAddress(mint)}
          </ExternalAnchor>
          <CopyButton value={mint} label={`Copy mint ${formatAddress(mint)}`} />
        </span>
      </div>

      {moving.length > 0 && (
        <div className="mb-8">
          <MovingTable
            rows={moving.map((item) => ({ item, count: 1, since: item.at }))}
            markets={new Map()}
            siteDemo={config.demoMode}
            attribution={attribution}
            subtitle={`Every move of ${symbol} in the list, newest first.`}
          />
        </div>
      )}

      <section>
        <h2 className="mb-3 text-title font-semibold">Before the news</h2>
        {mine.length === 0 ? (
          <StateFrame
            icon={Newspaper}
            title="No Who knew note yet"
            action={
              <Link
                href="/who-knew"
                className="inline-flex min-h-11 items-center text-body font-medium underline"
              >
                See all Who knew notes
              </Link>
            }
          >
            The agent reads news about {identity ? symbol : 'this token'} as it arrives.{' '}
            {answer?.text}
          </StateFrame>
        ) : (
          <>
            <WhoKnewRows notes={mine} config={config} />
            <AttributionLine text={attribution.text} url={attribution.url} className="mt-2" />
          </>
        )}
      </section>
      <CoingeckoAttribution notes={mine} url={config.attribution.coingeckoUrl} always />
    </>
  );
}
