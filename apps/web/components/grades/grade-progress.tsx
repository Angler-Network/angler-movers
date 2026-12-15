import type { GradeProgress } from '@angler-movers/core';
import { formatCount, plural } from '@/src/core.ts';
import { formatDuration } from '@/src/lib/format/duration.ts';

/** Where the notes stand in the grading step, so an empty hit rate has a reason. */
export function GradeProgressList({
  progress,
  delaySec,
}: {
  progress: GradeProgress;
  delaySec: number;
}) {
  const { notes, withoutExpectation, waiting, due, graded, ungraded, firstHourPassed } = progress;
  if (notes === 0) return null;
  const noCall = withoutExpectation === notes && firstHourPassed;
  const counts: [number, string][] = [
    [withoutExpectation, 'without a call'],
    [waiting, `waiting for ${plural(waiting, 'its', 'their')} hour`],
    [due, 'ready and not graded yet'],
    [graded, 'graded'],
    [ungraded, 'could not be graded'],
  ];
  const parts = counts
    .filter(([count]) => count !== 0)
    .map(([count, what]) => `${formatCount(count)} ${what}`);
  return (
    <div className="mt-1.5 space-y-1.5 text-body text-app-muted">
      <p>
        {formatCount(notes)} {plural(notes, 'note')} so far: {parts.join(', ')}.
      </p>
      {noCall && (
        <p>
          At least {formatDuration(delaySec)} have passed since the first note, and none of the
          notes states a call, so there is nothing to grade. A note states calls only when the
          candles of its pool can be read.
        </p>
      )}
    </div>
  );
}
