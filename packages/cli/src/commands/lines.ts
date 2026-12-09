import {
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

export function eventLine(event: NewsEvent): string {
  return [
    event.publishedAt,
    event.symbol,
    event.mint,
    `news ${event.newsId}`,
    event.title,
    event.url,
  ]
    .map(plain)
    .join('  ');
}

export function whoKnewLine(note: WhoKnewNote): string {
  const noFlow = noFlowLine(note);
  return [
    note.id,
    note.createdAt,
    note.token.symbol,
    `news ${note.news.id}`,
    note.news.title,
    ...(noFlow ? [noFlow] : []),
  ]
    .map(plain)
    .join('  ');
}

export function earlyLine(note: EarlyActiveNote): string {
  return [note.id, note.createdAt, note.token.symbol, 'early buyers are active']
    .map(plain)
    .join('  ');
}

export function gradeLine({ token, expected, outcome, noteId }: Grade): string {
  const expectation = `expected ${expected.direction}/${expected.band}`;
  const result =
    outcome.status === 'graded'
      ? `realized ${signed(outcome.returnPct)} ${outcome.realizedDirection}/${outcome.realizedBand}, direction ${outcome.directionHit ? 'hit' : 'miss'}, band ${outcome.bandHit ? 'hit' : 'miss'}`
      : `ungraded: ${outcome.reason}`;
  return `${token.symbol}  ${expectation}  ${result}  ${noteId}`;
}

/** What a grade line means, in the thresholds the notes were graded with. In demo mode the candles are recorded. */
export function legendLines(
  { flatPct, largePct }: Config['grade']['thresholds'],
  demo: boolean,
): string[] {
  return [
    `Each line: the expected direction/size band, then the realized change over the hour after the note. A change under ${flatPct}% is flat, from ${largePct}% it is large, between is small.`,
    ...(demo
      ? [
          'Demo mode: the candles are recorded and cover an earlier hour than the notes, so these grades show how grading works, not how the notes did.',
        ]
      : []),
  ];
}

export function runLine({ grades, waiting, deferred, skipped, failed }: GradeRun): string {
  return `grade: ${grades.length} graded, ${waiting} waiting, ${deferred} deferred, ${skipped} without candles, ${failed} failed`;
}

export function noteLine(note: Note): string {
  const headline = toPlainText(note.draft.headline, evidenceById(note.evidence));
  return `${note.id}  ${formatTime(note.createdAt)}  ${moveLabel(note.move)}  ${note.move.token.mint}  ${headline}`;
}
