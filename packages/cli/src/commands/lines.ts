import {
  buyersLine,
  type Config,
  type EarlyActiveNote,
  evidenceById,
  formatTime,
  type Grade,
  type GradeRun,
  type NewsEvent,
  type Note,
  noFlowLine,
  toPlainText,
  type WhoKnewNote,
} from '@angler-movers/core';
import { moveLabel } from '../move-label.ts';

/** News text comes from third parties: a control character in a title or a URL must not reach the terminal. */
export function plain(text: string): string {
  return text.replace(/\p{Cc}/gu, ' ');
}

const signed = (pct: number) => `${pct > 0 ? '+' : ''}${pct.toFixed(2)}%`;

/** One news item that names a token, as it arrives. The note line that follows says what was found. */
export function eventLine(event: NewsEvent): string {
  return plain(
    `news arrived: ${event.symbol}, news ${event.newsId}, published ${formatTime(event.publishedAt)}: ${event.title}`,
  );
}

type Finding = Pick<WhoKnewNote, 'summary' | 'evidence'>;

/** How much of the window before publication the trade data covers, over all pools of the note. */
function coverageText(summary: NonNullable<Finding['summary']>): string {
  const covers = summary.map(({ dataFor = 'whole' }) => dataFor);
  if (covers.every((cover) => cover === 'whole')) return 'whole window covered';
  if (covers.every((cover) => cover === 'none')) return 'window not covered';
  return 'part of the window covered';
}

/** What a note found, in words: the buyers before publication and the window the data covers, or why no trade is shown. */
function findingText(note: Finding): string | undefined {
  if (!note.summary) return undefined;
  const noFlow = noFlowLine(note);
  if (noFlow) return noFlow;
  return [buyersLine(note), coverageText(note.summary)].filter(Boolean).join(', ');
}

export function whoKnewLine(note: WhoKnewNote): string {
  const finding = findingText(note);
  return plain(
    `note written: ${note.token.symbol}, news ${note.news.id}${finding ? `, ${finding}` : ''}`,
  );
}

export function earlyLine(note: EarlyActiveNote): string {
  return plain(`early note written: ${note.token.symbol}, early buyers are active`);
}

const hitWord = (hit: boolean | undefined) =>
  hit === undefined ? 'not stated' : hit ? 'hit' : 'miss';

/** One line per grade: what the note expected and what the hour did. A note with the three calls shows each call. */
export function gradeLine(grade: Grade): string {
  const { token, outcome, noteId } = grade;
  const result =
    outcome.status === 'ungraded'
      ? `ungraded: ${outcome.reason}`
      : 'calls' in outcome
        ? `realized ${signed(outcome.returnPct)}, ${Object.entries(outcome.calls)
            .map(([kind, call]) => `${kind} ${call?.realized} ${hitWord(call?.hit)}`)
            .join(', ')}`
        : `realized ${signed(outcome.returnPct)} ${outcome.realizedDirection}/${outcome.realizedBand}, direction ${outcome.directionHit ? 'hit' : 'miss'}, band ${outcome.bandHit ? 'hit' : 'miss'}`;
  const { expected } = grade;
  const expectation =
    'rule' in expected
      ? `expected size ${expected.size ?? '-'}, risk ${expected.risk ?? '-'}, direction ${expected.direction ?? '-'}`
      : `expected ${expected.direction}/${expected.band}`;
  return `${token.symbol}  ${expectation}  ${result}  ${noteId}`;
}

/** What a grade line means, in the thresholds the notes were graded with. In demo mode the candles are recorded. */
export function legendLines(
  { sizeFlatPct, sizeLargePct, crashPct }: Config['backtest'],
  demo: boolean,
): string[] {
  return [
    `Each line: what the note expected (the three calls: size, risk, direction), then the realized change over the hour after the note. An hour that moves under ${sizeFlatPct}% is flat, from ${sizeLargePct}% it is large, between is small; a sharp drop is a lowest price ${crashPct}% or more under the price of the note.`,
    ...(demo
      ? [
          'Demo mode: the candles are recorded and cover an earlier hour than the notes, so these grades show how grading works, not how the notes did.',
        ]
      : []),
  ];
}

/**
 * Every stored note falls in one count, so the counts add up to the notes stored: graded (those of
 * earlier runs too, with the new ones named when they differ), waiting, deferred, without candles,
 * failed, without an expectation, and hidden (written by an earlier version, so never read).
 */
export function runLine(
  { grades, earlier, waiting, deferred, skipped, failed, noExpectation }: GradeRun,
  hidden: number,
): string {
  const fresh = earlier > 0 ? ` (${grades.length} new)` : '';
  return `grade: ${grades.length + earlier} graded${fresh}, ${waiting} waiting, ${deferred} deferred, ${skipped} without candles, ${failed} failed, ${noExpectation} without an expectation, ${hidden} hidden`;
}

export function noteLine(note: Note): string {
  const headline = toPlainText(note.draft.headline, evidenceById(note.evidence));
  return `${note.id}  ${formatTime(note.createdAt)}  ${moveLabel(note.move)}  ${note.move.token.mint}  ${headline}`;
}
