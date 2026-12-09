import type { Config, Grade } from '@angler-movers/core';
import { STALL_RULE_CHANGE, thresholdsOf } from '@/src/core';
import { formatDuration } from '@/src/duration';

/**
 * What the rule depends on and where the hour is judged. The thresholds are the ones stored with
 * the grades; the current config is shown only before any grade exists.
 */
export function Method({ config, grades }: { config: Config; grades: readonly Grade[] }) {
  const { delaySec, maxCandleAgeSec, candleMinutes } = config.grade;
  const stored = thresholdsOf(grades);
  const used = stored.length > 0 ? stored : [config.grade.thresholds];
  const { tradesPageMax } = config.coingecko;

  return (
    <div className="grid gap-2 text-small leading-relaxed text-app-muted">
      <p>
        When a note is written, the agent states what it expects the price to do next: a direction
        (up, down, flat) and a size band. A rule in code derives it from the note's own evidence,
        and the note stores the inputs. No model takes part.
      </p>
      <p>
        The rule takes the price change over the window of the move and divides it by the hours of
        the window. That is the average pace of the window, not recent momentum. It expects the move
        to go on at that pace when the latest trades agree with its direction. Agreement means that
        the buys, for a rise, or the sells, for a fall, are at least the confirm share of the
        trades. When the trades disagree, the note has no expectation and is not graded. The trades
        are the latest the route returns: at most {tradesPageMax}, often about one minute on a busy
        pool. With fewer trades than the minimum, the note has no expectation either.
      </p>
      <p>
        Change of {STALL_RULE_CHANGE.date}: until then, a note whose trades disagreed with the move
        expected a flat hour.{' '}
        {config.demoMode
          ? 'The rule now makes no call there.'
          : `That call was right in ${STALL_RULE_CHANGE.right} of ${STALL_RULE_CHANGE.graded} graded notes on the live instance, so the rule now makes no call there.`}{' '}
        Grades made before the change are kept and shown, and the flat calls among them are counted
        apart from the up and down calls. The same holds after a change of the note text: the notes
        of earlier versions are hidden, but their grades are measured facts about the rule and stay
        in the count. A move whose pace is under the flat edge still expects a flat hour. The
        thresholds were not tuned to this sample.
      </p>
      <p>
        After {formatDuration(delaySec)} the agent reads the {candleMinutes}-minute candles of the
        same pool from CoinGecko and compares the price at the note with the price{' '}
        {formatDuration(delaySec)} later. A price is the close of the last candle that ended at or
        before that time, and at most {formatDuration(maxCandleAgeSec)} before it. A pool has no
        candle in a minute with no trades, and a gap is never filled: the note is then ungraded.
      </p>
      {config.demoMode && (
        <p>
          Demo mode: the candles are recorded and cover an earlier hour than the notes, so the
          grades here show how grading works, not how the notes did.
        </p>
      )}
      <p>
        Thresholds stored with the graded notes:{' '}
        {used.map((t) => (
          <span key={`${t.flatPct}-${t.largePct}-${t.confirmShare}-${t.minTrades}`}>
            a move under {t.flatPct}% is flat, from {t.largePct}% it is large, between is small; the
            confirm share is {Math.round(t.confirmShare * 100)}%; the minimum is {t.minTrades}{' '}
            trades.{' '}
          </span>
        ))}
        Limits: one pool per note, a small sample, and the direction of a move, not its cause. This
        is not financial advice.
      </p>
    </div>
  );
}
