import type { GradeProgress } from '@angler-movers/core';
import { plural } from '@/src/core';
import { formatDuration } from '@/src/duration';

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
  return (
    <div className="mt-1.5 space-y-1.5 text-small text-app-muted">
      <p>
        {notes} {plural(notes, 'note')} written by this version: {withoutExpectation} without a
        call, {waiting} waiting for {plural(waiting, 'its', 'their')} hour, {due} ready and not
        graded yet, {graded} graded, {ungraded} could not be graded.
      </p>
      {noCall && (
        <p>
          At least {formatDuration(delaySec)} have passed since the first note, and none of the
          notes states a call, so there is nothing to grade. A note states calls only once the
          models are trained and tested on held-out moves.
        </p>
      )}
    </div>
  );
}
