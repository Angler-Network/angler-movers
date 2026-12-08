import { base58Address } from '../address.ts';
import {
  BUY_TRADES_LABEL,
  PRICE_CHANGE_LABEL,
  SELL_TRADES_LABEL,
} from '../evidence/coingecko-items.ts';
import { WINDOWS } from '../evidence/window.ts';
import type { Evidence, Move } from '../model.ts';
import { bandOf, directionOf } from './bands.ts';
import type { GradeConfig } from './config.ts';
import type { Expectation } from './expectation-schema.ts';

const POOL_PATH = /\/pools\/([^/?#]+)$/;

function item(evidence: readonly Evidence[], kind: Evidence['kind'], label: string) {
  const found = evidence.find((e) => e.kind === kind && e.label === label);
  return found && typeof found.value === 'number' ? { ...found, value: found.value } : undefined;
}

/** The pool page is the source of the pool's figures, so its address is the pool the evidence describes. */
function poolOf(url: string): string | undefined {
  const address = POOL_PATH.exec(new URL(url).pathname)?.[1];
  return address && base58Address.safeParse(address).success ? address : undefined;
}

/**
 * The rule: a move goes on at its own pace (the change over the window, spread over its hours) when
 * the latest trades agree with its direction. The expected size of the next hour then falls in a
 * band. No expectation when the trades disagree with the move: until 8 December 2026 the rule said
 * "flat" there and was never right (see the method on the track record page). Nor when the evidence
 * lacks the price change, the trades (or has too few of them) or the pool.
 */
export function expectReaction(
  evidence: readonly Evidence[],
  window: Move['window'],
  { thresholds }: Pick<GradeConfig, 'thresholds'>,
): Expectation | undefined {
  const change = item(evidence, 'price_change', PRICE_CHANGE_LABEL);
  const buys = item(evidence, 'trades', BUY_TRADES_LABEL);
  const sells = item(evidence, 'trades', SELL_TRADES_LABEL);
  if (!change || !buys || !sells) return undefined;
  const pool = poolOf(change.source.url);
  const trades = buys.value + sells.value;
  if (!pool || trades < thresholds.minTrades) return undefined;

  const windowHours = WINDOWS[window].hours;
  const buyShare = buys.value / trades;
  const pace = change.value / windowHours;
  const confirmed =
    pace > 0 ? buyShare >= thresholds.confirmShare : buyShare <= 1 - thresholds.confirmShare;
  if (!confirmed) return undefined;
  const band = bandOf(pace, thresholds);

  return {
    rule: 'momentum_flow',
    direction: directionOf(pace, band),
    band,
    at: change.source.fetchedAt,
    pool,
    inputs: {
      changePct: change.value,
      windowHours,
      buys: buys.value,
      sells: sells.value,
      buyShare,
      expectedPct: pace,
    },
    evidence: [change.id, buys.id, sells.id],
    thresholds,
  };
}
