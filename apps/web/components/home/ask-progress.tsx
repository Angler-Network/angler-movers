'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { DOING, moveText, StepList } from '@/components/home/agent-steps.tsx';
import { span } from '@/src/lib/format/span.ts';
import { MS_PER_SEC } from '@/src/lib/format/time.ts';
import type { AskJob } from '@/src/run/ask.ts';

/**
 * A note being written for a visitor: the steps as they happen, read again every `pollSec`. When the
 * note is stored the page opens it; a failure stays on the step it stopped at, with its reason.
 */
export function AskProgress({
  initial,
  pollSec,
  serverNow,
}: {
  initial: AskJob;
  pollSec: number;
  /** The time of the server when it drew the page: the first render matches it, so the page hydrates without a mismatch. */
  serverNow: number;
}) {
  const router = useRouter();
  const [job, setJob] = useState(initial);
  const [now, setNow] = useState(serverNow);
  const [offset] = useState(() => serverNow - Date.now());

  useEffect(() => {
    if (job.state === 'done' && job.noteId) router.replace(`/notes/${job.noteId}`);
    if (job.state !== 'running') return;
    const tick = setInterval(() => setNow(Date.now() + offset), MS_PER_SEC);
    const read = setInterval(async () => {
      const response = await fetch(`/api/ask/${job.id}`, { cache: 'no-store' }).catch(
        () => undefined,
      );
      if (response?.ok) setJob((await response.json()) as AskJob);
    }, pollSec * MS_PER_SEC);
    return () => {
      clearInterval(tick);
      clearInterval(read);
    };
  }, [job.id, job.state, job.noteId, pollSec, router, offset]);

  const active = job.run.steps.find((step) => !step.endedAt);
  const status =
    job.state === 'failed'
      ? `No note for ${moveText(job.run)}: ${job.error ?? 'the note could not be written'}.`
      : job.state === 'done'
        ? 'The note is written. Opening it.'
        : `Writing a note on ${moveText(job.run)}: ${active ? DOING[active.key] : 'working'}, ${span(now - Date.parse(job.run.startedAt))} so far.`;

  return (
    <section
      aria-labelledby="ask-progress"
      className="surface-card rounded-2xl px-card-x py-card-y"
    >
      <h2 id="ask-progress" className="text-label font-semibold text-app-muted">
        The agent at work
      </h2>
      <p
        aria-live="polite"
        className={`mt-1 text-title font-semibold ${job.state === 'failed' ? 'text-app-danger' : ''}`}
      >
        {status}
      </p>
      <StepList run={job.run} now={now} />
      {job.state === 'running' && (
        <p className="mt-3 text-label text-app-muted">
          A note takes about a minute: the agent reads CoinGecko and the Angler feed, then the
          language model writes the note from the stored figures only. Keep this page open; it opens
          the note when it is ready.
        </p>
      )}
    </section>
  );
}
