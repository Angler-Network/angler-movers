import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { AskForm } from '@/components/home/ask-form.tsx';
import { AskProgress } from '@/components/home/ask-progress.tsx';
import { AskRetry } from '@/components/home/ask-retry.tsx';
import { BackLink } from '@/components/layout/back-link.tsx';
import { CoingeckoAttribution } from '@/components/note/sources/attribution.tsx';
import { formatAddress, loadConfig } from '@/src/core.ts';
import { clientFrom } from '@/src/lib/api/api.ts';
import { ask } from '@/src/run/ask.ts';

export const dynamic = 'force-dynamic';
// The page may start a note: it is not for a search index.
export const metadata: Metadata = { title: 'Why did this token move?', robots: { index: false } };

type Props = { searchParams: Promise<{ q?: string | string[] }> };

/**
 * The answer to "why did this token move?" at a stable address (`/ask?q=<symbol or mint>`): the
 * note when one is fresh, the agent at work while it writes one, the tokens a symbol may name, or
 * one line that says why there is no answer.
 */
export default async function AskPage({ searchParams }: Props) {
  const config = loadConfig();
  const raw = (await searchParams).q;
  const query = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? '';
  const answer = query ? await ask(config, query, clientFrom(await headers())) : undefined;
  if (answer?.kind === 'note') redirect(`/notes/${answer.noteId}`);
  if (answer?.kind === 'job' && answer.job.state === 'done' && answer.job.noteId) {
    redirect(`/notes/${answer.job.noteId}`);
  }

  return (
    <>
      <BackLink href="/">Home</BackLink>
      {/* The heading names a token only once one is found: a query that names none is never written back as a title. */}
      {answer?.kind === 'job' ? (
        <h1 className="mb-4 text-section font-semibold">
          Why did {answer.job.run.move.token.symbol} move?
        </h1>
      ) : (
        <h1 className="sr-only">Why did this token move?</h1>
      )}
      {answer?.kind === 'job' && (
        <AskProgress initial={answer.job} pollSec={config.webAsk.pollSec} serverNow={Date.now()} />
      )}
      {answer?.kind === 'choose' && (
        <section aria-labelledby="ask-choose" className="mb-6">
          <h2 id="ask-choose" className="text-title font-semibold">
            {query} names {answer.matches.length} Solana tokens on CoinGecko. Which one?
          </h2>
          <ul className="mt-2 divide-y divide-app-hairline surface-card rounded-2xl">
            {answer.matches.map((match) => (
              <li key={match.mint}>
                <a
                  href={`/ask?q=${encodeURIComponent(match.mint)}`}
                  rel="nofollow"
                  className="flex min-h-11 flex-wrap items-center gap-x-3 px-card-x py-2 hover:bg-app-chip"
                >
                  <span className="font-semibold">{match.symbol}</span>
                  <span>{match.name}</span>
                  <span className="text-label text-app-muted">market cap rank {match.rank}</span>
                  <span className="ml-auto font-mono text-label text-app-muted">
                    {formatAddress(match.mint)}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {answer?.kind === 'unknown' && (
        <p role="status" className="mb-4 text-setting-title font-normal">
          {answer.message}
        </p>
      )}
      {answer?.kind === 'wait' && (
        <AskRetry
          key={`wait-${answer.seconds}`}
          seconds={answer.seconds}
          reason={`You started a note in the last ${config.webAsk.cooldownSec} s.`}
        />
      )}
      {answer?.kind === 'busy' && (
        <AskRetry
          key="busy"
          seconds={config.webAsk.cooldownSec}
          reason={`The agent is writing ${config.webAsk.maxRunning} notes for visitors now.`}
        />
      )}
      {answer?.kind !== 'job' && (
        <div className="surface-card rounded-2xl px-card-x py-card-y">
          <AskForm value={query} />
        </div>
      )}
      <CoingeckoAttribution notes={[]} url={config.attribution.coingeckoUrl} always />
    </>
  );
}
