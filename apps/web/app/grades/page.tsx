import { Clock } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CoingeckoAttribution } from '@/components/attribution';
import { GradesTable } from '@/components/grade-row';
import { RateTile } from '@/components/rate-tile';
import { StateFrame } from '@/components/state-frame';
import { coingeckoAttribution } from '@/src/attribution';
import { heldOutReports, loadConfig } from '@/src/core';
import { formatDuration } from '@/src/duration';
import { directionLine } from '@/src/grade-card';
import { loadGrades } from '@/src/grades';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Track record' };

export default async function TrackRecord() {
  const config = loadConfig();
  const { noteIds, grades } = await loadGrades(config);
  const held = heldOutReports(config.grade.results);
  const tiles = held.filter(({ kind }) => kind !== 'direction');
  const direction = held.find(({ kind }) => kind === 'direction');
  // A note whose text is hidden (an earlier version) has no card here; the Method page lists it.
  const last = grades.filter((grade) => noteIds.has(grade.noteId)).slice(0, config.grade.lastShown);

  return (
    <div data-wide>
      <h1 className="text-section font-semibold">Track record</h1>
      <p className="mb-4 mt-1 text-body text-app-muted">
        We grade every call {formatDuration(config.grade.delaySec)} later against CoinGecko candles.
        The tiles rate the calls on moves the models never saw.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        {tiles.map((report) => (
          <RateTile key={report.kind} report={report} />
        ))}
      </div>
      {direction && (
        <p className="mt-4 text-body font-medium">
          {directionLine(direction, config.grade.results.asOf.continuation.threshold)}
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
