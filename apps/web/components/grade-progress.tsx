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
    <div className="mt-2 text-small text-app-muted">
      <p>
        {notes} {plural(notes, 'note')} written by this version: {withoutExpectation} without an
        expectation, {waiting} waiting for {plural(waiting, 'its', 'their')} hour, {due} ready and
        not graded yet, {graded} graded, {ungraded} could not be graded.
      </p>
      {noCall && (
        <p className="mt-1">
          At least {formatDuration(delaySec)} have passed since the first note, and none of the
          notes has an expectation, so there is nothing to grade. The rule makes a call only when
          the latest trades agree with the move.
        </p>
      )}
    </div>
  );
}
