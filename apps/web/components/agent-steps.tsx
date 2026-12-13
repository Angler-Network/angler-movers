'use client';

import type { AgentRun, RunStep, StepKey } from '@angler-movers/core';
import { Check, Clock, RotateCw } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ageOf } from '@/src/age';
import type { AgentView } from '@/src/agent-run';
import { signedPctText } from '@/src/format';

const STEPS: { key: StepKey; label: string }[] = [
  { key: 'found', label: 'Found the move' },
  { key: 'news', label: 'Checked the news' },
  { key: 'evidence', label: 'Collected the evidence' },
  { key: 'note', label: 'Wrote the note' },
  { key: 'grade', label: 'Graded it' },
];
const STEP_LABEL = Object.fromEntries(STEPS.map(({ key, label }) => [key, label])) as Record<
  StepKey,
  string
>;

/** What the agent does while a step runs, as the headline says it. */
export const DOING: Record<StepKey, string> = {
  found: 'finding the move',
  news: 'checking the news and collecting the evidence',
  evidence: 'collecting the evidence',
  note: 'the language model is writing the note',
  grade: 'grading the note',
};

const MS_PER_SEC = 1_000;
const SEC_PER_MIN = 60;
const MIN_PER_HOUR = 60;

const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  hour: '2-digit',
  minute: '2-digit',
});
const utc = (iso: string) => `${clock.format(new Date(iso))} UTC`;

/** "45 s", "1 min 40 s", "52 min", "2 h 5 min". */
export function span(ms: number): string {
  const sec = Math.max(0, Math.round(ms / MS_PER_SEC));
  if (sec < SEC_PER_MIN) return `${sec} s`;
  const min = Math.floor(sec / SEC_PER_MIN);
  if (min < MIN_PER_HOUR) {
    const rest = sec % SEC_PER_MIN;
    return min < 10 && rest > 0 ? `${min} min ${rest} s` : `${min} min`;
  }
  const rest = min % MIN_PER_HOUR;
  return `${Math.floor(min / MIN_PER_HOUR)} h${rest > 0 ? ` ${rest} min` : ''}`;
}

type State = 'done' | 'active' | 'failed' | 'due' | 'waiting';

/** The grade is not a step the agent runs while a visitor watches: it is due at its time, and the track record holds it. */
function stateOf(step: RunStep | undefined, now: number): State {
  if (!step) return 'waiting';
  if (step.failed) return 'failed';
  if (step.endedAt) return 'done';
  if (step.key === 'grade') return 'due';
  return Date.parse(step.startedAt) > now ? 'due' : 'active';
}

const MARK: Record<State, { className: string; text: string }> = {
  done: { className: 'border-app-accent bg-app-accent text-app-on-accent', text: 'done' },
  active: { className: 'border-app-brand text-app-brand motion-safe:animate-pulse', text: 'now' },
  failed: { className: 'border-app-hairline-strong text-app-muted', text: 'retrying' },
  due: { className: 'border-app-hairline-strong text-app-muted', text: 'due' },
  waiting: { className: 'border-app-hairline-strong text-app-faint', text: 'not reached' },
};

function Mark({ state }: { state: State }) {
  const { className } = MARK[state];
  return (
    <span
      aria-hidden
      className={`flex size-6 shrink-0 items-center justify-center rounded-full border-2 ${className}`}
    >
      {state === 'done' && <Check className="size-3.5" strokeWidth={3} />}
      {state === 'failed' && <RotateCw className="size-3.5" strokeWidth={2.5} />}
      {state === 'due' && <Clock className="size-3.5" />}
      {state === 'active' && <span className="size-2 rounded-full bg-app-brand" />}
    </span>
  );
}

/** When a step happened, or how long it has run, or when it is due. */
function when(step: RunStep | undefined, state: State, now: number): string {
  if (!step) return '';
  if (state === 'active') return `${span(now - Date.parse(step.startedAt))} so far`;
  if (state === 'due') {
    const left = Date.parse(step.startedAt) - now;
    return left > 0
      ? `due at ${utc(step.startedAt)}, in ${span(left)}`
      : `due at ${utc(step.startedAt)}: see the track record`;
  }
  return utc(step.endedAt ?? step.startedAt);
}

function Step({
  index,
  step,
  keyOf,
  now,
}: {
  index: number;
  step: RunStep | undefined;
  keyOf: StepKey;
  now: number;
}) {
  const state = stateOf(step, now);
  const label = STEP_LABEL[keyOf];
  const title =
    step?.href && state !== 'waiting' ? (
      <Link href={step.href} className="font-semibold underline">
        {label}
      </Link>
    ) : (
      <span className="font-semibold">{label}</span>
    );
  return (
    <li
      aria-current={state === 'active' ? 'step' : undefined}
      className={`flex gap-3 md:flex-col md:gap-2 ${state === 'waiting' ? 'text-app-faint' : ''}`}
    >
      <div className="flex items-center gap-2 md:w-full">
        <Mark state={state} />
        <span className="sr-only">
          Step {index + 1}, {MARK[state].text}:
        </span>
        {/* The line that joins the marks on a wide screen. */}
        <span aria-hidden className="hidden h-px flex-1 bg-app-hairline-strong md:block" />
      </div>
      <div className="min-w-0 text-body">
        <p>{title}</p>
        {step?.result && (
          <p className="text-label text-app-muted [overflow-wrap:anywhere]">{step.result}</p>
        )}
        <p className="text-label text-app-faint">{when(step, state, now)}</p>
      </div>
    </li>
  );
}

/** The five steps of one run, a row on a wide screen and a list on a phone. */
export function StepList({ run, now }: { run: AgentRun; now: number }) {
  const byKey = new Map(run.steps.map((step) => [step.key, step]));
  return (
    <ol className="mt-3 grid gap-3 md:grid-cols-5 md:gap-2">
      {STEPS.map(({ key }, index) => (
        <Step key={key} index={index} keyOf={key} step={byKey.get(key)} now={now} />
      ))}
    </ol>
  );
}

const signed = signedPctText;
const wroteNote = (run: AgentRun) => run.outcome?.kind === 'note';
/** A run that wrote no note is tried again on the next pass: a state, not an alarm. */
const retrying = (run: AgentRun) =>
  run.outcome?.kind === 'no-note' || run.outcome?.kind === 'failed';
export const moveText = (run: AgentRun) =>
  `${run.move.token.symbol} ${signed(run.move.changePct)} over ${run.move.window}`;

/** The one sentence a visitor reads first: what the agent does at this moment. */
function headline(view: AgentView, now: number): string {
  if (view.fromNotes) {
    return view.demo
      ? 'Demo mode: no agent runs here. These are the steps of the latest recorded note.'
      : 'The agent has not reported a step since it started. These are the steps of the latest note.';
  }
  const run = view.current;
  if (run) {
    const active = run.steps.find((step) => !step.endedAt && Date.parse(step.startedAt) <= now);
    const what = active ? DOING[active.key] : 'between two steps';
    return `Working on ${moveText(run)}: ${what}${active ? `, ${span(now - Date.parse(active.startedAt))} so far` : ''}.`;
  }
  if (view.scanningSince) {
    return `Scanning CoinGecko for moves, started ${ageOf(view.scanningSince, now)}.`;
  }
  if (view.nextCheckAt) {
    const left = Date.parse(view.nextCheckAt) - now;
    return left > 0
      ? `Waiting: the next check for moves is in ${span(left)}.`
      : 'The next check for moves is starting.';
  }
  return 'Waiting for the next check for moves.';
}

/**
 * The agent at work, on the home page: the five steps of the move it works on now (or of its last
 * run), each with its result and time, and its last runs. It reads the log again every
 * `refreshSec` seconds and counts the seconds of a running step between two reads.
 */
export function AgentSteps({ initial }: { initial: AgentView }) {
  const [view, setView] = useState(initial);
  const [offset] = useState(() => Date.parse(initial.now) - Date.now());
  const [now, setNow] = useState(() => Date.parse(initial.now));

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now() + offset), MS_PER_SEC);
    const read = setInterval(async () => {
      const response = await fetch('/api/agent', { cache: 'no-store' }).catch(() => undefined);
      if (response?.ok) setView((await response.json()) as AgentView);
    }, view.refreshSec * MS_PER_SEC);
    return () => {
      clearInterval(tick);
      clearInterval(read);
    };
  }, [offset, view.refreshSec]);

  // Between two runs the strip shows the newest run that wrote a note; a run that wrote none is listed below as retrying.
  const run = view.current ?? view.finished.find(wroteNote) ?? view.lastNote ?? view.finished[0];
  const history = view.finished.filter((past) => past !== run && past.id !== run?.id);

  return (
    <section
      aria-labelledby="agent-now"
      className="mb-6 surface-card rounded-2xl px-card-x py-card-y"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id="agent-now" className="text-label font-semibold text-app-muted">
          The agent now
        </h2>
        {run && (
          <span className="text-label text-app-muted">
            {view.current ? 'Run started' : 'Last run'} {utc(run.startedAt)}
          </span>
        )}
      </div>
      <p aria-live="polite" className="mt-1 text-title font-semibold">
        {headline(view, now)}
      </p>
      {run && (
        <>
          {!view.current && (
            <p className="mt-1 text-body text-app-muted">
              Steps of the last note: {moveText(run)}
              {run.outcome && `. Outcome: ${run.outcome.text}`}.
            </p>
          )}
          <StepList run={run} now={now} />
        </>
      )}
      {history.length > 0 && (
        <details className="mt-3 text-body">
          <summary className="min-h-11 cursor-pointer py-3 font-medium">
            Last {history.length} {history.length === 1 ? 'run' : 'runs'}
          </summary>
          <ul className="divide-y divide-app-hairline">
            {history.map((past) => (
              <li key={past.id} className="flex flex-wrap gap-x-2 py-1.5">
                <span className="text-app-faint tabular-nums">{utc(past.startedAt)}</span>
                <span className="font-medium">{moveText(past)}</span>
                <span className="text-app-muted" title={past.outcome?.text}>
                  {past.outcome?.noteId ? (
                    <Link href={`/notes/${past.outcome.noteId}#main`} className="underline">
                      {past.outcome.text}
                    </Link>
                  ) : retrying(past) ? (
                    'no note yet, retrying next pass'
                  ) : (
                    past.outcome?.text
                  )}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
