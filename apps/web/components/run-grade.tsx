import type { Grade } from '@angler-movers/core';
import Link from 'next/link';
import { ExternalAnchor } from '@/components/external-link';
import { CALL_ORDER, callsOf, REASONS } from '@/components/grade-row';
import { Facts } from '@/components/run-step';
import { changeDirection, formatPrice, formatTime, signedPct } from '@/src/core';
import { formatDuration } from '@/src/duration';
import { TONE } from '@/src/format';
import { CALL_TITLES } from '@/src/grade-card';
import { utcSeconds } from '@/src/note-lead';
import type { RecordedRun } from '@/src/recorded-run';
import { span } from '@/src/span';

const MS_PER_SEC = 1_000;

/** The id of a calls model file is the time it was made: shown as a time when it reads as one. */
const modelName = (id: string) => (Number.isNaN(Date.parse(id)) ? id : `of ${formatTime(id)}`);

function Calls({ grade }: { grade: Grade }) {
  const calls = callsOf(grade);
  return (
    <ul aria-label="The calls and how the hour graded them" className="grid gap-1">
      {CALL_ORDER.map((kind) => {
        const call = calls[kind];
        if (!call) return null;
        return (
          <li key={kind} title={call.title}>
            <span className="text-app-muted">{CALL_TITLES[kind]} call:</span> {call.text}
            {call.detail && ` ${call.detail}`},{' '}
            {call.hit === undefined ? (
              <span className="text-app-muted">not stated</span>
            ) : (
              <span className={`font-medium ${call.hit ? 'text-app-accent' : 'text-app-danger'}`}>
                {call.hit ? 'hit' : 'miss'}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Graded({ grade }: { grade: Grade }) {
  const { outcome } = grade;
  if (outcome.status !== 'graded') {
    return (
      <p>
        Not graded: {REASONS[outcome.reason]}{' '}
        <ExternalAnchor href={grade.source.url} className="underline">
          The candles it read
        </ExternalAnchor>
        .
      </p>
    );
  }
  const later = formatDuration(
    (Date.parse(grade.gradedHour) - Date.parse(grade.notedAt)) / MS_PER_SEC,
  );
  return (
    <>
      <Facts
        rows={[
          [
            'Price at the note',
            <>
              {formatPrice(outcome.start.usd)}{' '}
              <span className="text-label text-app-muted">
                candle of {formatTime(outcome.start.candleTime)}
              </span>
            </>,
          ],
          [
            `${later} later`,
            <>
              {formatPrice(outcome.end.usd)}{' '}
              <span className="text-label text-app-muted">
                candle of {formatTime(outcome.end.candleTime)}
              </span>
            </>,
          ],
          [
            'Change',
            <ExternalAnchor
              key="change"
              href={grade.source.url}
              className={`font-semibold hover:underline ${TONE[changeDirection(outcome.returnPct)]}`}
            >
              {signedPct(outcome.returnPct)}
              <span className="sr-only">, from CoinGecko pool candles</span>
            </ExternalAnchor>,
          ],
        ]}
      />
      <Calls grade={grade} />
    </>
  );
}

/** The grade of the note an hour later, or when it is due when the grader has not stored one. */
export function RunGrade({
  step,
  now,
  demo,
}: {
  step: RecordedRun['grade'];
  now: number;
  demo: boolean;
}) {
  const { grade, dueAt } = step;
  if (!grade) {
    const left = Date.parse(dueAt) - now;
    return (
      <p>
        No grade is stored for this note yet. It is due at {utcSeconds(dueAt)}
        {left > 0 ? `, in ${span(left)}` : ': the grader has not stored it yet'}.
      </p>
    );
  }
  return (
    <>
      <p className="text-app-muted">
        The grader read the CoinGecko pool candles of the hour after the note. Graded at{' '}
        {utcSeconds(grade.gradedAt)}.
        {demo && ' Demo mode: the grade is computed from recorded candles when the page loads.'}
      </p>
      <Graded grade={grade} />
      {'rule' in grade.expected && (
        <p className="text-label text-app-muted">
          The calls come from the calls model file {modelName(grade.expected.model)}, not from the
          language model.
        </p>
      )}
      <p>
        <Link href="/grades" className="font-medium underline">
          See every graded note
        </Link>
      </p>
    </>
  );
}
