import type { CallsGrade, Config, MomentumGrade } from '@angler-movers/core';
import { STALL_RULE_CHANGE, thresholdsOf } from '@/src/core.ts';
import { directionRule } from '@/src/grades/grade-card.ts';
import { formatDuration } from '@/src/lib/format/duration.ts';

/**
 * What the rule depends on and where the hour is judged. The thresholds are the ones stored with
 * the grades; the current config is shown only before any grade exists.
 */
function EarlierRuleMethod({
  config,
  grades,
}: {
  config: Config;
  grades: readonly MomentumGrade[];
}) {
  const stored = thresholdsOf(grades);
  const { tradesPageMax } = config.coingecko;

  return (
    <div className="grid gap-2 text-body leading-relaxed text-app-muted">
      <p>
        Earlier rule, kept for its stored grades: until 9 December 2026 a note stated one direction
        (up, down, flat) and a size band, derived by a rule in code from the note's own evidence. No
        model took part.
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
          ? 'From then on the rule made no call there.'
          : `That call was right in ${STALL_RULE_CHANGE.right} of ${STALL_RULE_CHANGE.graded} graded notes on the live instance, so from then on the rule made no call there.`}{' '}
        Grades made before the change are kept and shown, and the flat calls among them are counted
        apart from the up and down calls. The same holds after a change of the note text: the notes
        written under older rules are hidden, but their grades are measured facts about the rule and
        stay in the count. A move whose pace is under the flat edge still expects a flat hour. The
        thresholds were not tuned to this sample.
      </p>
      <p>
        Thresholds stored with the graded notes:{' '}
        {stored.map((t) => (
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

/** The distinct label edges the grades of the three calls were judged with, as stored; the config only before any grade. */
function edgesUsed(config: Config, grades: readonly CallsGrade[]) {
  const stored = new Map(
    grades.map(({ expected }) => [JSON.stringify(expected.edges), expected.edges]),
  );
  const { sizeFlatPct, sizeLargePct, crashPct } = config.backtest;
  return stored.size > 0
    ? [...stored.values()]
    : [{ flatPct: sizeFlatPct, largePct: sizeLargePct, crashPct }];
}

export function Method({
  config,
  momentum,
  calls,
}: {
  config: Config;
  momentum: readonly MomentumGrade[];
  calls: readonly CallsGrade[];
}) {
  const { delaySec, maxCandleAgeSec, candleMinutes } = config.grade;
  return (
    <div className="grid gap-2 text-body leading-relaxed text-app-muted">
      <p>
        Each note states three calls about the next hour, from small models trained on past moves.
        Size: will the hour be flat, small or large. Risk: will the lowest price of the hour be a
        sharp drop under the price of the note. Direction: does the move go on or turn. The
        direction is stated only when the model is strong on it; otherwise the note says the
        direction is unclear, and the size and risk calls still stand.{' '}
        {directionRule(config.grade.results.asOf.continuation.threshold)} No word list takes part:
        the models read figures of the pool.
      </p>
      <p>
        Each call is graded on its own against three simple guesses. The first always gives the most
        common answer of the moves the model learned from. The second always gives the most common
        answer of the moves it is tested on. The third is a coin flip between the answers the call
        chooses from. A call is worth something only above the best of the three. The models learned
        from the earlier moves and were tested once on later ones; the page shows only that test on
        moves they had not seen and the live grades, never a rate on the moves a model learned from.
        The tested moves are many pools on few days, so they are not independent. The sample is the
        pools that CoinGecko lists today; pools that died are under-represented.
      </p>
      <p>
        After {formatDuration(delaySec)} the agent reads the {candleMinutes}-minute candles of the
        same pool from CoinGecko and compares the price at the note with the price{' '}
        {formatDuration(delaySec)} later. A price is the close of the last candle that ended at or
        before that time, and at most {formatDuration(maxCandleAgeSec)} before it. A pool has no
        candle in a minute with no trades, and a gap is never filled: the note is then ungraded. The
        lowest price of the hour is the lowest low of the candles that opened in it. An hour whose
        price ends {config.grade.maxRiseTimes} times its start or more is ungraded and shown with
        both prices: one trade in a pool whose liquidity was pulled makes such a jump, and nobody
        could sell at that price. A fall is always graded.
      </p>
      <p>
        {edgesUsed(config, calls).map((edges) => (
          <span key={JSON.stringify(edges)}>
            Edges: an hour that moves under {edges.flatPct}% is flat, from {edges.largePct}% it is
            large, between is small; a sharp drop is a lowest price {edges.crashPct}% or more under
            the price of the note. They were chosen on the earlier moves, not on graded notes.{' '}
          </span>
        ))}
        A direction that ends flat is a miss, as the earlier rule counted it.
      </p>
      {config.demoMode && (
        <p>
          Demo mode: the candles are recorded and cover an earlier hour than the notes, so the
          grades here show how grading works, not how the notes did.
        </p>
      )}
      {momentum.length > 0 && <EarlierRuleMethod config={config} grades={momentum} />}
      <p>
        Limits: one pool per note, a small sample, and the size of a move, not its cause. This is
        not financial advice.
      </p>
    </div>
  );
}
