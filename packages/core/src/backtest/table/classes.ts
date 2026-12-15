import { bandOf } from '../../grade/schema/bands.ts';
import type { BacktestRow } from './row-schema.ts';

/** The three edges of the calls, chosen on the train rows of the table (docs/backtest.md). */
export type Edges = { sizeFlatPct: number; sizeLargePct: number; crashPct: number };

export type Classes = {
  size: 'flat' | 'small' | 'large';
  risk: 'crash' | 'no_crash';
  continuation: 'continued' | 'reversed' | 'flat';
};

type Graded = Extract<BacktestRow['label'], { status: 'graded' }>;

/** The class of each call, from the outcome of the hour after the move. The rules are the ones of the contract. */
export function classesOf(
  label: Graded,
  moveDirection: BacktestRow['moveDirection'],
  { sizeFlatPct, sizeLargePct, crashPct }: Edges,
): Classes {
  const size = bandOf(label.returnPct, { flatPct: sizeFlatPct, largePct: sizeLargePct });
  const crashed = label.maxDropPct !== null && label.maxDropPct <= -crashPct;
  const wentOn = moveDirection === 'up' ? label.returnPct > 0 : label.returnPct < 0;
  return {
    size,
    risk: crashed ? 'crash' : 'no_crash',
    continuation: size === 'flat' ? 'flat' : wentOn ? 'continued' : 'reversed',
  };
}
