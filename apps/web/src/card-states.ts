import type { ServiceStatus } from '@angler-movers/core';
import { formatTime } from './core.ts';

const SEC_PER_MIN = 60;

/**
 * What a move card says where the model has written no summary. While the language model answers,
 * the summary comes with the next pass of the watcher, so it says how long that is at most. When
 * the model does not answer, it says since when: the last time it did, the only time the agent
 * stored.
 */
export function summaryLine(
  writer: Pick<ServiceStatus, 'state' | 'lastOkAt'>,
  passIntervalSec: number,
): string {
  if (writer.state !== 'failing') {
    return `Summary in about ${Math.max(1, Math.ceil(passIntervalSec / SEC_PER_MIN))} min`;
  }
  return writer.lastOkAt
    ? `No summary: the language model has not answered since ${formatTime(writer.lastOkAt)}`
    : 'No summary: the language model is not answering';
}

/** The card was made while the Angler feed gave no answer: it says when, so "no news" is never read into it. */
export const newsNotChecked = (cardAt: string) =>
  `News not checked: the Angler feed did not answer at ${formatTime(cardAt)}.`;
