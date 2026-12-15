import { plural } from '../../../note/index.ts';
import type { SeriesFlow } from '../../../trades-before-news/index.ts';
import { type Ids, say } from '../sentence.ts';
import type { Key } from './draft-types.ts';

/** Why a window whose data starts early enough is still not covered, when the data ends before the publication. */
const endReason = (key: Key, ids: Ids) =>
  ids.has(key('dataEnd')) ? ` The data ends [[${key('dataEnd')}]].` : '';

export function coverageSentence(key: Key, flow: SeriesFlow, ids: Ids) {
  const options = { cite: [key('windowCovered')], brief: true };
  return say(
    ids,
    flow.analysis.coverage.windowCovered
      ? 'The trade data covers the whole window.'
      : ids.has(key('coveredRange'))
        ? `These trades cover only part of the window, [[${key('coveredRange')}]], so the figures describe that part of it.${endReason(key, ids)}`
        : `These trades do not cover the whole window, so the figures describe part of it.${endReason(key, ids)}`,
    options,
  );
}

export function baselineSentence(key: Key, flow: SeriesFlow, ids: Ids) {
  const { windowCovered, baselineCovered } = flow.analysis.coverage;
  if (windowCovered && baselineCovered) {
    // A window with no trade is said so: three zeros would read as a finding.
    if (flow.analysis.baseline.wallets === 0) {
      return say(
        ids,
        `In the baseline window [[${key('baselineRange')}]] before it, there were no trades.`,
      );
    }
    return say(
      ids,
      `In the baseline window [[${key('baselineRange')}]] before it, buys were [[${key('baseline.buyUsd')}]] and sells [[${key('baseline.sellUsd')}]], made by [[${key('baseline.wallets')}]] ${plural(flow.analysis.baseline.wallets, 'wallet')}.`,
    );
  }
  return say(
    ids,
    `The data does not hold the baseline window [[${key('baselineRange')}]], so the flow is not compared with the flow before it.`,
  );
}

/**
 * A pool with no trade in the window gets one line, not a page of zeros. "Holds no trade" is said
 * only of a window the data covers; where the data starts after the window starts, the line says
 * there is no data for the window and when the data starts.
 */
export function emptySentence(
  pool: string,
  flow: SeriesFlow,
  key: Key,
  { anyFlow }: { anyFlow: boolean },
  ids: Ids,
) {
  const { windowCovered, from } = flow.analysis.coverage;
  const noData = !windowCovered && from > flow.analysis.windowStart;
  // A pool with no data is the first card a short post drops, unless no pool of the note has any.
  const options = { cite: [key('windowCovered')], brief: !noData || !anyFlow };
  if (noData) {
    return say(
      ids,
      `The trade data of the pool [[${pool}.address]] starts at [[${key('dataStart')}]]; trades before it were not read. The window [[${key('windowRange')}]] before publication begins earlier, so the note has no data for it and shows no figure for it.`,
      options,
    );
  }
  if (!windowCovered) {
    return say(
      ids,
      `The data holds no trade of the pool [[${pool}.address]] in the part of the window [[${key('windowRange')}]] before publication that it covers. It does not cover the whole window.${endReason(key, ids)}`,
      options,
    );
  }
  return say(
    ids,
    `The data holds no trade of the pool [[${pool}.address]] in the window [[${key('windowRange')}]] before publication.`,
    options,
  );
}
