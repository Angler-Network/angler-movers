import type { Metadata } from 'next';
import { CoingeckoAttribution } from '@/components/attribution';
import { Card, FoldCard } from '@/components/card';
import { Method } from '@/components/grade-method';
import { GradeProgressList } from '@/components/grade-progress';
import { GradeRow } from '@/components/grade-row';
import { ListCard } from '@/components/list-card';
import { OlderNotes } from '@/components/older-notes';
import { ShowMore } from '@/components/show-more';
import {
  countOlder,
  createGrader,
  formatTime,
  gradeProgress,
  loadConfig,
  NOTE_FORMATS,
  plural,
  STALL_RULE_CHANGE,
  summarizeGrades,
} from '@/src/core';
import { formatDuration } from '@/src/duration';
import { bandLine, hiddenLine, populationLine } from '@/src/grade-card';
import { listNotes } from '@/src/notes';
import { paged, pageOf } from '@/src/paging';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Track record' };

const percent = (share: number | null) =>
  share === null ? 'none yet' : `${Math.round(share * 100)}%`;

export default async function TrackRecord({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const page = pageOf((await searchParams).page);
  const config = loadConfig();
  const older = await countOlder(config);
  const notes = await listNotes(config);
  const noteIds = new Set(notes.map((note) => note.id));
  // A grade of the current format whose note the web view does not show (it failed the grounding
  // check) is not shown either. A grade of an earlier format stays: its note text is hidden, not its grade.
  const grades = (await createGrader(config).list()).filter(
    (grade) => grade.format !== NOTE_FORMATS.move || noteIds.has(grade.noteId),
  );
  const summary = summarizeGrades(grades);
  const progress = gradeProgress(notes, grades, config.grade, new Date());
  const { rows: shown, remaining } = paged(grades, page, config.gradesPageSize);
  const hidden = hiddenLine(
    summary.graded,
    grades.filter((grade) => grade.outcome.status === 'graded' && !noteIds.has(grade.noteId))
      .length,
  );
  const rated = summary.moving.graded >= config.grade.minRated;
  const band = bandLine(summary, config.grade.minRated);

  return (
    <>
      <h1 className="text-2xl font-semibold">Track record</h1>
      <p className="mb-4 mt-1 text-body text-app-muted">
        Each note states what the price is expected to do. After{' '}
        {formatDuration(config.grade.delaySec)} the agent grades that call against the CoinGecko
        candles, and this page counts the hits and the misses.
      </p>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <Card title="Hit rate">
          {rated ? (
            <>
              <p className="text-3xl font-semibold tabular-nums">{percent(summary.movingRate)}</p>
              <p className="mt-1 text-small text-app-muted">
                of {summary.moving.graded} graded up or down {plural(summary.moving.graded, 'call')}{' '}
                had the right direction ({summary.moving.hits} of {summary.moving.graded}). A rule
                that always said flat would have scored {percent(summary.alwaysFlatRate)} on the
                same notes.
              </p>
            </>
          ) : (
            <>
              <p className="text-xl font-semibold">
                {summary.moving.graded} graded up or down {plural(summary.moving.graded, 'call')}:
                too few to rate
              </p>
              <p className="mt-1 text-small text-app-muted">
                The hit rate shows from {config.grade.minRated} graded up or down calls; a rate of
                one or a few calls says little.
                {summary.moving.graded > 0 &&
                  ` So far ${summary.moving.hits} of ${summary.moving.graded} ${plural(summary.moving.graded, 'call had', 'calls had')} the right direction.`}
              </p>
            </>
          )}
          {hidden && <p className="mt-3 text-small font-medium">{hidden}</p>}
          <ul className="mt-3 space-y-1.5 text-small text-app-muted">
            {summary.flat.graded > 0 && (
              <li>
                Flat expected, counted apart: {summary.flat.hits} of {summary.flat.graded} right.
                The rule changed on {STALL_RULE_CHANGE.date}; see the method.
              </li>
            )}
            <li>{populationLine(summary, progress)}</li>
            {band && <li>{band}</li>}
            {summary.ungraded > 0 && (
              <li>
                {summary.ungraded} {plural(summary.ungraded, 'note')} could not be graded and
                {plural(summary.ungraded, ' is', ' are')} not counted.
              </li>
            )}
          </ul>
          <GradeProgressList progress={progress} delaySec={config.grade.delaySec} />
          {summary.period && (
            <p className="mt-3 text-small text-app-muted">
              Period covered: {formatTime(summary.period.from)} to {formatTime(summary.period.to)}.
            </p>
          )}
        </Card>

        <FoldCard title="Method" hint="how a note is graded">
          <Method config={config} grades={grades} />
        </FoldCard>

        {grades.length === 0 ? (
          <p className="text-app-muted">
            No graded notes yet. A note is graded {formatDuration(config.grade.delaySec)} after it
            is written.
          </p>
        ) : (
          <ListCard>
            {shown.map((grade) => (
              <GradeRow
                key={grade.noteId}
                grade={grade}
                demo={config.demoMode}
                noteShown={noteIds.has(grade.noteId)}
              />
            ))}
          </ListCard>
        )}
      </div>
      <ShowMore
        href={`/grades?page=${page + 1}`}
        remaining={remaining}
        size={config.gradesPageSize}
      />
      <OlderNotes count={older.notes} />
      <CoingeckoAttribution url={config.attribution.coingeckoUrl} always />
    </>
  );
}
