import type { CallKind, CallReport, Grade, GradeProgress, GradeSummary } from '@angler-movers/core';
import { formatCount, formatTime, plural } from '../core.ts';

const percent = (share: number): string => shareText(share);

/**
 * Says which notes the hit rate counts. The rate covers every stored grade, also the grades of
 * earlier note versions whose text is hidden; the progress line below it covers this version only.
 */
export function populationLine(
  summary: Pick<GradeSummary, 'graded'>,
  progress: Pick<GradeProgress, 'notes' | 'graded'>,
): string {
  const all = `${formatCount(summary.graded)} graded ${plural(summary.graded, 'note')}`;
  if (progress.notes === 0 || progress.graded === summary.graded) return `${all}.`;
  return `${formatCount(progress.graded)} ${plural(progress.graded, 'note')} graded under the current rules, ${formatCount(summary.graded)} including notes under older rules.`;
}

/** The share of notes whose size band was right: shown only from the number of graded notes that the hit rate also needs. */
export function bandLine(
  summary: Pick<GradeSummary, 'graded' | 'bandRate'>,
  minRated: number,
): string | undefined {
  if (summary.bandRate === null || summary.graded < minRated) return undefined;
  return `The size band was right in ${percent(summary.bandRate)}.`;
}

/**
 * Says up front that graded notes have hidden text. The rows are the proof of the rate, so a reader
 * must know when some of them cannot be opened, and that their grades count all the same.
 */
export function hiddenLine(graded: number, hidden: number): string | undefined {
  if (hidden === 0) return undefined;
  const who =
    hidden === graded
      ? `All ${graded} graded ${plural(graded, 'note')}`
      : `${hidden} of the ${graded} graded ${plural(graded, 'note')}`;
  const rest = hidden === graded ? ' A note under the current rules counts once it is graded.' : '';
  return `${who} ${plural(hidden, 'was', 'were')} written under older rules. Their text is hidden and their grades still count in the hit rate.${rest}`;
}

/** The calls a note states, in the order a note shows them. */
export const CALL_TITLES = { size: 'Size', risk: 'Risk', direction: 'Direction' } as const;

export const CALL_QUESTIONS = {
  size: 'Will the next hour be flat, small or large?',
  risk: 'Will the next hour drop sharply?',
  direction: 'Does the move go on or turn?',
} as const;

/** What a class of a call means, in the words of a note. */
export const CLASS_TEXT: Record<string, string> = {
  flat: 'flat',
  small: 'small move',
  large: 'large move',
  no_crash: 'no sharp drop',
  crash: 'sharp drop',
  continued: 'goes on',
  reversed: 'turns',
  unclear: 'unclear',
};

/** A threshold of the results file with two decimals, as the note states it: "28.79%". */
export const edgePercent = (pct: number): string => `${pct.toFixed(TILE_DECIMALS)}%`;

/** What a sharp drop is, so a grade of the risk call can be checked. */
export const dropLine = (crashPct: number): string =>
  `A sharp drop is a lowest price of the hour ${edgePercent(crashPct)} or more under the price of the note.`;

/** The class of a call in words; the risk classes carry the threshold they are judged by. */
export function callText(kind: keyof typeof CALL_TITLES, name: string, crashPct: number): string {
  if (kind === 'risk') {
    return `${name === 'crash' ? 'a drop' : 'no drop'} of ${edgePercent(crashPct)} or more`;
  }
  return CLASS_TEXT[name] ?? name;
}

/**
 * "Stated" belongs to the direction alone: size and risk are called on every move, the direction
 * only when the model is sure of it.
 */
export const callCount = (kind: CallReport['kind'], count: number): string =>
  `${count} ${kind === 'direction' ? 'stated ' : ''}${plural(count, 'call')}`;

/**
 * The three baselines of a call and the moves counted. Under `minRated` moves they are not shown:
 * 0% and 100% from two notes would read as a finding.
 */
export function baselineLine(
  report: Pick<CallReport, 'n' | 'trainMajority' | 'heldOutMajority' | 'coinFlip'>,
  minRated: number,
): string {
  if (report.n < minRated) {
    return `The simple guesses are not shown: ${formatCount(report.n)} ${plural(report.n, 'move')} counted is too small a sample for them to mean anything.`;
  }
  return `Simple guesses to beat: always the most common answer of the earlier moves, ${percent(report.trainMajority)}; always the most common answer of these moves, ${percent(report.heldOutMajority)}; a coin flip, ${percent(report.coinFlip)}. The gain is measured against the best of them. Moves counted: ${report.n}.`;
}

const points = (share: number) => Number((Math.abs(share) * 100).toFixed(TILE_DECIMALS));

/** How far a call stands above (or below) the better of its two baselines, in points of rate. */
export function gainLine(gain: number | null): string {
  if (gain === null) return 'no call stated yet';
  const size = points(gain);
  if (size === 0) return 'level with the best simple guess';
  return `${size.toFixed(TILE_DECIMALS)} points ${gain > 0 ? 'above' : 'below'} the best simple guess`;
}

/** The one line that leads the card of the test on unseen moves: the call with the largest gain, said plainly when the gain is none. */
export function headlineLine(
  report: Pick<CallReport, 'kind' | 'rate' | 'gain'> | undefined,
): string {
  if (!report || report.rate === null || report.gain === null) {
    return 'No call has been tested on moves the model had not seen yet.';
  }
  const call = CALL_TITLES[report.kind].toLowerCase();
  if (report.gain <= 0) {
    return `No call beats the best simple guess. The best is ${call}: right in ${percent(report.rate)} of its calls, ${gainLine(report.gain)}.`;
  }
  return `The call that gains most over the best simple guess is ${call}: right in ${percent(report.rate)} of its calls, ${gainLine(report.gain)}.`;
}

/**
 * What the page says of the direction, from the threshold of the model file: the confidence a direction
 * is stated at, or null when no confidence chosen on the earlier moves made it beat its baselines.
 */
export function directionRule(threshold: number | null): string {
  return threshold === null
    ? 'No confidence chosen on the earlier moves made the direction beat the simple guesses, so no direction is stated and every note says it is unclear.'
    : `The direction is stated when the model gives continuing or turning a probability of at least ${Math.round(threshold * 100)}%.`;
}

/** The line of a direction that no graded call has stated; undefined when the model states directions. */
export const directionNeverLine = (threshold: number | null): string | undefined =>
  threshold === null ? `Never stated. ${directionRule(threshold)}` : undefined;

/**
 * Why the track record page shows no direction, from the held-out record: the moves it was tested on
 * and how many of them the model stated a direction on.
 */
export const directionWithheldLine = ({ moves, stated }: { moves: number; stated: number }) =>
  `Direction is not published. In the held-out backtest no confidence chosen on the earlier moves made it beat the simple guesses, so the model stated a direction on ${formatCount(stated)} of ${formatCount(moves)} moves, and every note says the direction is unclear.`;

const TILE_DECIMALS = 2;

/** A share as a percent with two decimals, as the track record tiles show it: "57.63%". */
export const shareText = (share: number): string => `${(share * 100).toFixed(TILE_DECIMALS)}%`;

/**
 * Whether a rate beats its best simple guess, with the gap in points: two decimals, the true minus,
 * and a no-break space so the unit never wraps to a line of its own.
 */
export function beatText(gain: number): string {
  const points = Number((gain * 100).toFixed(TILE_DECIMALS));
  const size = `${Math.abs(points).toFixed(TILE_DECIMALS)} pts`;
  if (points === 0) return `level with it, ${size}`;
  return points > 0 ? `beats it, +${size}` : `does not beat it, −${size}`;
}

/** What a record of a call counts: held-out moves, live graded notes, or the stated directions. */
export function sampleText(kind: CallKind, live: boolean, count: number): string {
  if (kind === 'direction') return `${formatCount(count)} stated ${plural(count, 'call')}`;
  return live
    ? `${formatCount(count)} graded ${plural(count, 'note')}`
    : `${formatCount(count)} ${plural(count, 'move')}`;
}

/** A grade as these lines read it: when its note was written and whether its hour was graded. */
type Graded = { notedAt: string; outcome: { status: Grade['outcome']['status'] } };

const isGraded = (grade: Pick<Graded, 'outcome'>) => grade.outcome.status === 'graded';

/** The subtitle of the table of grades: it lists the notes that could not be graded too. */
export function gradesTableLine(grades: readonly Pick<Graded, 'outcome'>[]): string {
  const graded = grades.filter(isGraded).length;
  return `${formatCount(grades.length)} ${plural(grades.length, 'note')}, ${formatCount(graded)} graded, newest first`;
}

/** When the live graded notes were written, so a live rate is read with its window; undefined with none. */
export function liveWindowLine(grades: readonly Graded[]): string | undefined {
  const times = grades
    .filter(isGraded)
    .map((grade) => grade.notedAt)
    .sort();
  const [from, to] = [times[0], times.at(-1)];
  if (!from || !to) return undefined;
  return `The live graded notes were written from ${formatTime(from)} to ${formatTime(to)}.`;
}
