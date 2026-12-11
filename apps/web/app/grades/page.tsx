import type { Metadata } from 'next';
import { CoingeckoAttribution } from '@/components/attribution';
import { CallReports } from '@/components/call-reports';
import { Card, FoldCard } from '@/components/card';
import { Method } from '@/components/grade-method';
import { GradeProgressList } from '@/components/grade-progress';
import { GradeRow } from '@/components/grade-row';
import { ListCard } from '@/components/list-card';
import { OlderNotes } from '@/components/older-notes';
import { ShowMore } from '@/components/show-more';
import {
  callsGrades,
  countOlder,
  createGrader,
  formatTime,
  gradeProgress,
  headlineCall,
  heldOutReports,
  liveReports,
  loadConfig,
  momentumGrades,
  NOTE_FORMATS,
  plural,
  STALL_RULE_CHANGE,
  summarizeGrades,
} from '@/src/core';
import { formatDuration } from '@/src/duration';
import { bandLine, headlineLine, hiddenLine, populationLine } from '@/src/grade-card';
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
  const momentum = momentumGrades(grades);
  const calls = callsGrades(grades);
  const summary = summarizeGrades(momentum);
  const progress = gradeProgress(notes, grades, config.grade, new Date());
  const { rows: shown, remaining } = paged(grades, page, config.gradesPageSize);
  const hidden = hiddenLine(
    summary.graded,
    momentum.filter((grade) => grade.outcome.status === 'graded' && !noteIds.has(grade.noteId))
      .length,
  );
  const rated = summary.moving.graded >= config.grade.minRated;
  const band = bandLine(summary, config.grade.minRated);

  const { results } = config.grade;
  const held = heldOutReports(results);
  const live = liveReports(calls, results);
  const threshold = results.asOf.continuation.threshold;

  return (
    <>
      <h1 className="text-section font-semibold">Track record</h1>
      <p className="mb-4 mt-1 text-body text-app-muted">
        Each note states three calls about the next hour: the size of the move, the risk of a sharp
        drop, and whether the move goes on or turns. After {formatDuration(config.grade.delaySec)}{' '}
        the agent grades each call on its own against the CoinGecko candles. A call counts only
        above its baselines.
      </p>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <Card title="Held-out test">
          <p className="text-title font-semibold">{headlineLine(headlineCall(held))}</p>
          <p className="mt-1 text-body text-app-muted">
            Measured on {results.test.rows} moves over {results.test.distinctDays} days, from{' '}
            {formatTime(results.test.from)} to {formatTime(results.test.to)}, all later than the
            moves the models were fitted on. A rate on the fitted moves is never shown. The moves of
            one day are not independent, so the interval is wider than it looks.
          </p>
          <CallReports
            reports={held}
            minRated={config.grade.minRated}
            directionThreshold={threshold}
          />
        </Card>

        {calls.length > 0 && (
          <Card title="Live record of the calls">
            {config.demoMode && (
              <p className="text-body font-medium">
                Demo data: recorded notes graded on recorded candles.
              </p>
            )}
            <p className="text-body text-app-muted">
              Notes of the agent graded after their hour, per call, against the same baselines.
            </p>
            <CallReports
              reports={live}
              minRated={config.grade.minRated}
              directionThreshold={threshold}
            />
          </Card>
        )}

        {progress.notes > 0 && (
          <Card title="Notes written by this version">
            <GradeProgressList progress={progress} delaySec={config.grade.delaySec} />
          </Card>
        )}

        {momentum.length > 0 && (
          <Card title="Earlier rule: one direction and a size band">
            {rated ? (
              <>
                <p className="text-hero font-semibold tabular-nums">
                  {percent(summary.movingRate)}
                </p>
                <p className="mt-1 text-body text-app-muted">
                  of {summary.moving.graded} graded up or down{' '}
                  {plural(summary.moving.graded, 'call')} had the right direction (
                  {summary.moving.hits} of {summary.moving.graded}). A rule that always said flat
                  would have scored {percent(summary.alwaysFlatRate)} on the same notes. This rule
                  stated no call after 9 December 2026.
                </p>
              </>
            ) : (
              <p className="text-body text-app-muted">
                {summary.moving.graded} graded up or down {plural(summary.moving.graded, 'call')}:
                too few to rate. So far {summary.moving.hits} had the right direction.
              </p>
            )}
            {hidden && <p className="mt-3 text-body font-medium">{hidden}</p>}
            <ul className="mt-3 space-y-1.5 text-body text-app-muted">
              {summary.flat.graded > 0 && (
                <li>
                  Flat expected, counted apart: {summary.flat.hits} of {summary.flat.graded} right.
                  The rule changed on {STALL_RULE_CHANGE.date}.
                </li>
              )}
              <li>{populationLine(summary, { notes: 0, graded: summary.graded })}</li>
              {band && <li>{band}</li>}
              {summary.ungraded > 0 && (
                <li>
                  {summary.ungraded} {plural(summary.ungraded, 'note')} could not be graded and
                  {plural(summary.ungraded, ' is', ' are')} not counted.
                </li>
              )}
            </ul>
            {summary.period && (
              <p className="mt-3 text-body text-app-muted">
                Period covered: {formatTime(summary.period.from)} to {formatTime(summary.period.to)}
                .
              </p>
            )}
          </Card>
        )}

        <FoldCard title="Method" hint="how a note is graded">
          <Method config={config} momentum={momentum} calls={calls} />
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
