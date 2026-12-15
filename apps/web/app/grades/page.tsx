import { Clock } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { GradesTable } from '@/components/grades/grade-row.tsx';
import { RateTile } from '@/components/grades/rate-tile.tsx';
import { StateFrame } from '@/components/layout/state-frame.tsx';
import { CoingeckoAttribution } from '@/components/note/sources/attribution.tsx';
import { formatCount, formatTime, loadConfig, trackRecord } from '@/src/core.ts';
import { directionWithheldLine, liveWindowLine } from '@/src/grades/grade-card.ts';
import { loadGrades } from '@/src/grades/grades.ts';
import { formatDuration } from '@/src/lib/format/duration.ts';
import { coingeckoAttribution } from '@/src/notes/view/attribution.ts';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Track record' };

export default async function TrackRecord() {
  const config = loadConfig();
  const { noteIds, grades, calls } = await loadGrades(config);
  const { results, minRated } = config.grade;
  const record = trackRecord(results, calls, minRated);
  // A note whose text is hidden (an earlier version) has no card here; the Method page lists it.
  const last = grades.filter((grade) => noteIds.has(grade.noteId)).slice(0, config.grade.lastShown);

  return (
    <div data-wide>
      <h1 className="text-section font-semibold">Track record</h1>
      <p className="mb-4 mt-1 text-body text-app-muted">
        We grade every call {formatDuration(config.grade.delaySec)} later against CoinGecko candles.
        Each tile shows the held-out backtest next to the live graded notes, each against its own
        best simple guess.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        {record.pairs.map((pair) => (
          <RateTile key={pair.kind} pair={pair} minRated={minRated} />
        ))}
      </div>
      <p className="mt-3 text-label text-app-muted">
        Held-out backtest: {formatCount(results.test.rows)} moves from{' '}
        {formatTime(results.test.from)} to {formatTime(results.test.to)}, later than every move the
        models learned from. Live: the notes of the agent, graded after their hour; a note that
        could not be graded is not counted. {liveWindowLine(calls)}
        {config.demoMode && ' Demo data: recorded notes graded on recorded candles.'}
      </p>
      {record.directionWithheld && (
        <p className="mt-4 text-body font-medium">
          {directionWithheldLine(record.directionWithheld)}
        </p>
      )}
      {last.length === 0 ? (
        <StateFrame icon={Clock} title="No graded note yet" className="mt-8">
          A note is graded {formatDuration(config.grade.delaySec)} after it is written.
        </StateFrame>
      ) : (
        <div className="mt-8">
          <GradesTable
            title="Last graded notes"
            subtitle={`The ${last.length} newest, each graded ${formatDuration(config.grade.delaySec)} after it was written`}
            grades={last}
            demo={config.demoMode}
            attribution={coingeckoAttribution(config)}
            shown={() => true}
          />
        </div>
      )}
      <p className="mt-6 text-body">
        <Link href="/grades/method" className="font-medium underline">
          How the calls are graded
        </Link>
      </p>
      <CoingeckoAttribution url={config.attribution.coingeckoUrl} always />
    </div>
  );
}
