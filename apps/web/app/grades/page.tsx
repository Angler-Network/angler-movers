import type { Metadata } from 'next';
import { Card } from '@/components/card';
import { GradeRow } from '@/components/grade-row';
import { ATTRIBUTION_TEXT, createGrader, loadConfig, summarizeGrades } from '@/src/core';
import { formatDuration } from '@/src/duration';
import { formatMoment } from '@/src/format';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Track record' };

const percent = (share: number | null) =>
  share === null ? 'none yet' : `${Math.round(share * 100)}%`;

export default async function TrackRecord() {
  const config = loadConfig();
  const { delaySec, maxCandleAgeSec, candleMinutes, thresholds } = config.grade;
  const grades = await createGrader(config).list();
  const summary = summarizeGrades(grades);

  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">Track record</h1>
      <div className="grid gap-4">
        <Card title="Hit rate">
          <p className="text-3xl font-semibold tabular-nums">{percent(summary.directionRate)}</p>
          <p className="mt-1 text-[13px] text-app-muted">
            of {summary.graded} graded {summary.graded === 1 ? 'note' : 'notes'} had the right
            direction. The size band was right in {percent(summary.bandRate)}.
            {summary.ungraded > 0 &&
              ` ${summary.ungraded} could not be graded and are not counted.`}
          </p>
          {summary.period && (
            <p className="mt-1 text-[13px] text-app-muted">
              Period covered: {formatMoment(summary.period.from)} to{' '}
              {formatMoment(summary.period.to)}.
            </p>
          )}
        </Card>

        <Card title="Method">
          <p className="text-[13px] leading-relaxed text-app-muted">
            When a note is written, the agent states what it expects the price to do next: a
            direction and a size band. A rule in code derives it from the note's own evidence, and
            the note stores the inputs. The rule expects a move to go on at its own pace when the
            latest trades agree with it, and to stall when they do not. After{' '}
            {formatDuration(delaySec)} the agent reads the {candleMinutes}-minute candles of the
            same pool from Coingecko and compares the price at the note with the price{' '}
            {formatDuration(delaySec)} later. A price is the close of the last candle that ended at
            or before that time, and at most {formatDuration(maxCandleAgeSec)} before it. Pools have
            no candle in a minute with no trades, and a gap is never filled: the note is then
            ungraded. A move under {thresholds.flatPct}% is flat; from {thresholds.largePct}% it is
            large. Limits: one pool per note, a small sample, and a note whose evidence does not
            support an expectation is not graded. This is not financial advice.
          </p>
        </Card>

        {grades.length === 0 ? (
          <p className="text-app-muted">
            No graded notes yet. A note is graded {formatDuration(delaySec)} after it is written.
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
