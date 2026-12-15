import { Clock } from 'lucide-react';
import type { Metadata } from 'next';
import { CallReports } from '@/components/grades/call-reports.tsx';
import { Method } from '@/components/grades/grade-method.tsx';
import { GradeProgressList } from '@/components/grades/grade-progress.tsx';
import { GradesTable } from '@/components/grades/grade-row.tsx';
import { BackLink } from '@/components/layout/back-link.tsx';
import { ShowMore } from '@/components/layout/show-more.tsx';
import { StateFrame } from '@/components/layout/state-frame.tsx';
import { CoingeckoAttribution } from '@/components/note/sources/attribution.tsx';
import { Card, FoldCard } from '@/components/ui/card.tsx';
import {
  formatCount,
  formatTime,
  gradeProgress,
  headlineCall,
  heldOutReports,
  liveReports,
  loadConfig,
  plural,
  STALL_RULE_CHANGE,
  summarizeGrades,
} from '@/src/core.ts';
import {
  bandLine,
  gradesTableLine,
  headlineLine,
  hiddenLine,
  liveWindowLine,
  populationLine,
  shareText,
} from '@/src/grades/grade-card.ts';
import { loadGrades } from '@/src/grades/grades.ts';
import { formatDuration } from '@/src/lib/format/duration.ts';
import { paged, pageOf } from '@/src/lib/format/paging.ts';
import { coingeckoAttribution } from '@/src/notes/view/attribution.ts';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Method' };

const percent = (share: number | null) => (share === null ? 'none yet' : shareText(share));

export default async function MethodPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const page = pageOf((await searchParams).page);
  const config = loadConfig();
  const { notes, noteIds, grades, momentum, calls } = await loadGrades(config);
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
      <BackLink href="/grades">Track record</BackLink>
      <h1 className="text-section font-semibold">Method</h1>
      <p className="mb-4 mt-1 text-body text-app-muted">
        Each note states three calls about the next hour: the size of the move, the risk of a sharp
        drop, and whether the move goes on or turns. After {formatDuration(config.grade.delaySec)}{' '}
        the agent grades each call on its own against the CoinGecko candles. A call is worth
        something only when it beats the best simple guess; each result below says whether it does.
      </p>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <Card title="Held-out backtest on moves the model had not seen">
          <p className="text-title font-semibold">{headlineLine(headlineCall(held))}</p>
          <p className="mt-1 text-body text-app-muted">
            Measured on {results.test.rows} moves over {results.test.distinctDays} days, from{' '}
            {formatTime(results.test.from)} to {formatTime(results.test.to)}, all later than the
            moves the models learned from. A rate on the moves a model learned from is never shown.
            The moves of one day are not independent, so the interval is wider than it looks.
          </p>
          <CallReports
            reports={held}
            minRated={config.grade.minRated}
            directionThreshold={threshold}
            crashPct={results.edges.crashPct}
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
              Notes of the agent graded after their hour, per call, against the same simple guesses.{' '}
              {liveWindowLine(calls)}
            </p>
            <CallReports
              reports={live}
              minRated={config.grade.minRated}
              directionThreshold={threshold}
              crashPct={results.edges.crashPct}
            />
          </Card>
        )}

        {progress.notes > 0 && (
          <Card title="Where the notes stand">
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
                  {formatCount(summary.ungraded)} {plural(summary.ungraded, 'note')} could not be
                  graded and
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
          <StateFrame icon={Clock} title="No graded note yet">
            A note is graded {formatDuration(config.grade.delaySec)} after it is written.
          </StateFrame>
        ) : (
          <GradesTable
            title="Graded notes"
            subtitle={gradesTableLine(grades)}
            grades={shown}
            demo={config.demoMode}
            attribution={coingeckoAttribution(config)}
            shown={(noteId) => noteIds.has(noteId)}
          />
        )}
      </div>
      <ShowMore
        href={`/grades/method?page=${page + 1}`}
        remaining={remaining}
        size={config.gradesPageSize}
      />
      <CoingeckoAttribution url={config.attribution.coingeckoUrl} always />
    </>
  );
}
