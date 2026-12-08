import type { Metadata } from 'next';
import { Card } from '@/components/card';
import { Method } from '@/components/grade-method';
import { GradeRow } from '@/components/grade-row';
import { ATTRIBUTION_TEXT, createGrader, loadConfig, summarizeGrades } from '@/src/core';
import { formatDuration } from '@/src/duration';
import { formatMoment } from '@/src/format';
import { listNotes } from '@/src/notes';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Track record' };

const percent = (share: number | null) =>
  share === null ? 'none yet' : `${Math.round(share * 100)}%`;

export default async function TrackRecord() {
  const config = loadConfig();
  const noteIds = new Set((await listNotes(config)).map((note) => note.id));
  // A grade whose note the web view does not show (it failed the grounding check) is not shown either.
  const grades = (await createGrader(config).list()).filter((grade) => noteIds.has(grade.noteId));
  const summary = summarizeGrades(grades);

  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">Track record</h1>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <Card title="Hit rate">
          <p className="text-3xl font-semibold tabular-nums">{percent(summary.directionRate)}</p>
          <p className="mt-1 text-[13px] text-app-muted">
            of {summary.graded} graded {summary.graded === 1 ? 'note' : 'notes'} had the right
            direction. A rule that always said flat would have scored{' '}
            {percent(summary.alwaysFlatRate)} on the same notes.
          </p>
          <ul className="mt-2 text-[13px] text-app-muted">
            <li>
              Up or down expected: {summary.moving.hits} of {summary.moving.graded} right.
            </li>
            <li>
              Flat expected: {summary.flat.hits} of {summary.flat.graded} right. A flat hour is
              common, so these hits are the easy ones.
            </li>
            <li>The size band was right in {percent(summary.bandRate)}.</li>
            {summary.ungraded > 0 && (
              <li>{summary.ungraded} could not be graded and are not counted.</li>
            )}
          </ul>
          {summary.period && (
            <p className="mt-1 text-[13px] text-app-muted">
              Period covered: {formatMoment(summary.period.from)} to{' '}
              {formatMoment(summary.period.to)}.
            </p>
          )}
        </Card>

        <Card title="Method">
          <Method config={config} grades={grades} />
        </Card>

        {grades.length === 0 ? (
          <p className="text-app-muted">
            No graded notes yet. A note is graded {formatDuration(config.grade.delaySec)} after it
            is written.
          </p>
        ) : (
          <ul className="overflow-hidden rounded-2xl border border-app-hairline bg-app-card shadow-sm">
            {grades.map((grade) => (
              <GradeRow key={grade.noteId} grade={grade} demo={config.demoMode} />
            ))}
          </ul>
        )}
      </div>
      <p className="mt-8 text-center text-[12px] text-app-muted">
        <a
          href={config.attribution.coingeckoUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          {ATTRIBUTION_TEXT}
        </a>
      </p>
    </>
  );
}
