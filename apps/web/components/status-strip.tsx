import type { StatusReport } from '@angler-movers/core';
import { whoKnewLine } from '@/src/activity-line';
import { ageOf } from '@/src/age';
import { pausedParts, plural } from '@/src/core';

type Props = { status: StatusReport; demo: boolean };

/** The first line a visitor reads: whether the agent runs, what it watches, and which part is paused. */
function headline({ status, demo }: Props): string {
  if (demo) return 'Demo mode: recorded data, no agent is running.';
  if (!status.lastCheckAt) return 'No check yet: the agent has not finished a pass.';
  const checked = `Last check ${ageOf(status.lastCheckAt)}.`;
  if (!status.running) return `Agent not running. ${checked}`;
  const watched = [
    status.tokensWatched ? `${status.tokensWatched} ${plural(status.tokensWatched, 'token')}` : '',
    status.poolsWatched ? `${status.poolsWatched} ${plural(status.poolsWatched, 'pool')}` : '',
  ]
    .filter(Boolean)
    .join(' and ');
  const news = status.newsAnalysed
    ? `The news watcher analysed ${status.newsAnalysed} news ${plural(status.newsAnalysed, 'item')} in the last ${status.newsHours} h.`
    : '';
  return ['Agent live.', checked, watched && `${watched} watched.`, news].filter(Boolean).join(' ');
}

export function StatusStrip({ status, demo }: Props) {
  const paused = demo ? [] : pausedParts(status);
  const live = demo || status.running;
  return (
    <section
      aria-label="Agent status"
      className="mb-6 rounded-card border border-app-hairline bg-app-card shadow-card px-card-x py-3 text-body"
    >
      <p className="flex items-start gap-2">
        <span
          aria-hidden
          className={`mt-1.5 size-2 shrink-0 rounded-full ${demo ? 'bg-app-faint' : live ? 'bg-app-brand' : 'bg-app-warn'}`}
        />
        <span>{headline({ status, demo })}</span>
      </p>
      {!demo && <p className="mt-1 pl-4 text-app-muted">{whoKnewLine(status.whoKnew)}</p>}
      {paused.map(({ service, text }) => (
        <p key={service} className="mt-1 flex items-start gap-2 text-app-warn">
          <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-app-warn" />
          <span>{text}</span>
        </p>
      ))}
    </section>
  );
}
