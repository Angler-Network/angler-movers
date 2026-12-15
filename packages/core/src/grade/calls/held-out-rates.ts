import type { Evidence } from '../../data-model.ts';
import { heldOutReports } from '../report/report.ts';
import type { Results } from '../schema/results-schema.ts';

const SHARE_PERCENT = 100;

const rounded = (pct: number, decimals: number) => {
  const scale = 10 ** decimals;
  return Math.round(pct * scale) / scale;
};

/** Each held-out rate a note stores, by its label, as a share of the results file. */
function heldOutShares(results: Results): Map<string, number> {
  const shares = new Map<string, number>();
  for (const report of heldOutReports(results)) {
    if (report.rate === null) continue;
    shares.set(`Hit rate of the ${report.kind} call in the held-out backtest`, report.rate);
    shares.set(
      `Best blind guess for the ${report.kind} call in the held-out backtest`,
      Math.max(report.majority, report.coinFlip),
    );
  }
  return shares;
}

/**
 * Notes written before the rates had two decimals store them with one ("57.6" for 570 of 989). A
 * read gives such an item the two decimals of the same results file ("57.63"), so a note and the
 * track record page state one figure the same way. An item whose value is not that file's figure
 * at one decimal (another results file) is kept as stored.
 */
export function withTwoDecimalHeldOutRates<T extends { evidence: Evidence[] }>(
  note: T,
  results: Results,
): T {
  const shares = heldOutShares(results);
  let changed = false;
  const evidence = note.evidence.map((item) => {
    const share = shares.get(item.label);
    if (item.kind !== 'track_record' || share === undefined || typeof item.value !== 'number') {
      return item;
    }
    const pct = share * SHARE_PERCENT;
    if (item.value !== rounded(pct, 1) || item.value === rounded(pct, 2)) return item;
    changed = true;
    return { ...item, value: rounded(pct, 2) };
  });
  return changed ? { ...note, evidence } : note;
}
