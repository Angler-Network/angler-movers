import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CoingeckoAttribution } from '@/components/attribution';
import { BackLink } from '@/components/back-link';
import { CopyButton } from '@/components/copy-button';
import { ExternalAnchor } from '@/components/external-link';
import { MovingCard } from '@/components/moving-card';
import { TokenAvatar } from '@/components/token-avatar';
import { WhoKnewRows } from '@/components/who-knew-rows';
import { base58Address, formatAddress, loadConfig, plural } from '@/src/core';
import { listMoving } from '@/src/moving';
import { listNotes } from '@/src/notes';
import { listWhoKnew } from '@/src/who-knew';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ mint: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Token ${formatAddress((await params).mint)}` };
}

/** What the agent holds about one token: its Who knew events and its current move. */
export default async function TokenPage({ params }: Props) {
  const { mint } = await params;
  if (!base58Address.safeParse(mint).success) notFound();
  const config = loadConfig();
  const [events, moves] = await Promise.all([listWhoKnew(config), listNotes(config)]);
  const mine = events.filter((note) => note.token.mint === mint);
  const moving = (await listMoving(config, moves)).filter((item) => item.move.token.mint === mint);
  const symbol = mine[0]?.token.symbol ?? moving[0]?.move.token.symbol ?? formatAddress(mint);
  const { explorerUrl, explorerAccountPath } = config.solana;
  const days = config.whoKnew.backfillDays;

  return (
    <>
      <BackLink href="/who-knew">All Who knew notes</BackLink>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <TokenAvatar symbol={symbol} image={mine[0]?.token.image} size="detail" />
        <h1 className="text-section font-semibold">{symbol}</h1>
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
        <section className="mb-8">
          <h2 className="mb-3 text-title font-semibold">Moving now</h2>
          <ul className="grid gap-3">
            {moving.map((item) => (
              <MovingCard key={item.id} item={item} />
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-title font-semibold">Before the news</h2>
        {mine.length === 0 ? (
          <div className="space-y-2 text-body">
            <p>
              No news about {symbol} in the Angler feed in the last {days} {plural(days, 'day')}.
            </p>
            <p className="text-app-muted">
              The agent reads the news of the last {days} {plural(days, 'day')} and every new item.
              It writes a note when the news names this token and the trade data holds the 15
              minutes before it.{' '}
              <Link href="/who-knew" className="underline">
                See all Who knew notes
              </Link>
              .
            </p>
          </div>
        ) : (
          <WhoKnewRows notes={mine} config={config} />
        )}
      </section>
      <CoingeckoAttribution notes={mine} url={config.attribution.coingeckoUrl} always />
    </>
  );
}
