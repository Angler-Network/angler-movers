import type { StatusReport } from '@angler-movers/core';
import { whoKnewLine } from '@/src/activity-line';
import { ageOf } from '@/src/age';
import { pausedParts, plural } from '@/src/core';

type Props = { status: StatusReport; demo: boolean };

const count = (n: number) => n.toLocaleString('en-US');

/** The state in one word and what the agent watches, as short parts of one line. */
function parts({ status, demo }: Props): {
  state: string;
  tone: 'live' | 'off' | 'demo';
  facts: string[];
} {
  if (demo)
    return { state: 'Demo mode', tone: 'demo', facts: ['recorded data, no agent is running'] };
  if (!status.lastCheckAt)
    return { state: 'Starting', tone: 'off', facts: ['no pass finished yet'] };
  const checked = `checked ${ageOf(status.lastCheckAt)}`;
  if (!status.running) return { state: 'Agent stopped', tone: 'off', facts: [`last ${checked}`] };
  return {
    state: 'Live',
    tone: 'live',
    facts: [
      checked,
      status.tokensWatched
        ? `${count(status.tokensWatched)} ${plural(status.tokensWatched, 'token')} watched`
        : '',
      status.poolsWatched
        ? `${count(status.poolsWatched)} ${plural(status.poolsWatched, 'pool')}`
        : '',
      status.newsAnalysed
        ? `${count(status.newsAnalysed)} news ${plural(status.newsAnalysed, 'item')} in ${status.newsHours} h`
        : '',
    ].filter(Boolean),
  };
}

const DOT = { live: 'bg-app-brand', off: 'bg-app-warn', demo: 'bg-app-faint' } as const;

/** One line a visitor reads first: whether the agent runs and what it watches; a paused part, and the news watcher on demand. */
export function StatusStrip({ status, demo }: Props) {
  const paused = demo ? [] : pausedParts(status);
  const { state, tone, facts } = parts({ status, demo });
  return (
    <section aria-label="Agent status" className="mb-5 text-label text-app-muted">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span aria-hidden className={`size-2 shrink-0 rounded-full ${DOT[tone]}`} />
        <span className="font-medium text-app-ink">{state}</span>
        {facts.map((fact) => (
          <span key={fact} className="before:mr-2 before:content-['·']">
            {fact}
          </span>
        ))}
        {paused.map(({ service, text }) => (
          <span
            key={service}
            className="rounded-chip bg-app-warn/15 px-2 py-0.5 font-medium text-app-warn"
          >
            {text}
          </span>
        ))}
      </p>
      {!demo && (
        <details className="mt-1 pl-4">
          <summary className="w-fit cursor-pointer select-none">What the news watcher did</summary>
          <p className="mt-1 max-w-prose">{whoKnewLine(status.whoKnew)}</p>
        </details>
      )}
    </section>
  );
}
