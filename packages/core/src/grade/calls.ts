import { z } from 'zod';
import { bandOf } from './bands.ts';

/** The three calls a note states about the next hour. */
export const CALL_KINDS = ['size', 'risk', 'direction'] as const;
export type CallKind = (typeof CALL_KINDS)[number];

/**
 * The classes of each call: the labels of the backtest set (docs/backtest.md) and of the live grade,
 * so the held-out rate and the live rate measure the same thing.
 */
export const CLASSES = {
  size: ['flat', 'small', 'large'],
  risk: ['no_crash', 'crash'],
  direction: ['continued', 'reversed', 'flat'],
} as const;
export type ClassOf<K extends CallKind> = (typeof CLASSES)[K][number];

export const sizeSchema = z.enum(CLASSES.size);
export const riskSchema = z.enum(CLASSES.risk);
export const continuationSchema = z.enum(CLASSES.direction);
export type Continuation = z.infer<typeof continuationSchema>;
/** What a note says about the direction: the class it expects, or that it cannot tell. */
export const directionCallSchema = z.enum(['continued', 'reversed', 'unclear']);

/** The classes a call chooses between: a flat hour is never a stated direction. */
const CHOICES: { [K in CallKind]: readonly ClassOf<K>[] } = {
  size: CLASSES.size,
  risk: CLASSES.risk,
  direction: ['continued', 'reversed'],
};

export type Edges = { flatPct: number; largePct: number; crashPct: number };

export const edgesSchema = z.object({
  flatPct: z.number().positive(),
  largePct: z.number().positive(),
  crashPct: z.number().positive(),
});

export type MoveDirection = 'up' | 'down';

/**
 * What the hour after a note turned out to be, in the classes of the three calls. `maxDropPct` is the
 * lowest low of the candles that opened in the hour against the start price (zero or less); null when
 * none opened, which is no crash, as in the table.
 */
export function realizedClasses(
  { returnPct, maxDropPct }: { returnPct: number; maxDropPct: number | null },
  moveDirection: MoveDirection,
  edges: Edges,
) {
  const size = bandOf(returnPct, edges);
  const hourDirection = returnPct > 0 ? 'up' : 'down';
  return {
    size,
    risk: maxDropPct !== null && maxDropPct <= -edges.crashPct ? 'crash' : 'no_crash',
    direction:
      size === 'flat' ? 'flat' : hourDirection === moveDirection ? 'continued' : 'reversed',
  } as const;
}

export type Counts = Partial<Record<string, number>>;

export type Baselines = {
  n: number;
  /** The share of the class most common in the train split. */
  trainMajority: number;
  /** The share of the class most common among the moves counted. */
  heldOutMajority: number;
  /** The stricter of the two: always calling a class can score as high as either. */
  majority: number;
  coinFlip: number;
};

/**
 * The baselines of a call, as shares of the moves counted: always calling the class most common in
 * the train split, always calling the class most common among the moves counted, and a coin flip (1
 * over the classes the call chooses between). The first can sit far below the second when the mix of
 * classes shifts between the splits, so a call is worth something only above the best of the three.
 */
export function baselines(kind: CallKind, counts: Counts, trainMajorityClass: string): Baselines {
  const n = Object.values(counts).reduce<number>((sum, count) => sum + (count ?? 0), 0);
  if (n === 0) return { n, trainMajority: 0, heldOutMajority: 0, majority: 0, coinFlip: 0 };
  const trainMajority = (counts[trainMajorityClass] ?? 0) / n;
  const heldOutMajority = Math.max(...Object.values(counts).map((count) => (count ?? 0) / n));
  return {
    n,
    trainMajority,
    heldOutMajority,
    majority: Math.max(trainMajority, heldOutMajority),
    coinFlip: 1 / CHOICES[kind].length,
  };
}

/** The honest gain of a rate: how far it is above the best baseline. */
export const gainOver = (rate: number, { majority, coinFlip }: Baselines) =>
  rate - Math.max(majority, coinFlip);
