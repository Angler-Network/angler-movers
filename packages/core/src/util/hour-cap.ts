import { MS_PER_HOUR } from './time.ts';

export interface HourCap {
  /** True and counted when fewer than the maximum started in the last hour; false when over it. */
  take(): boolean;
  /** Gives back the slot of the last `take`, for work that did not cost a call. */
  refund(): void;
}

/** A sliding one-hour budget for work that costs API calls. */
export function createHourCap(max: number, now: () => number = Date.now): HourCap {
  const startedAt: number[] = [];
  return {
    take() {
      const since = now() - MS_PER_HOUR;
      while (startedAt.length > 0 && (startedAt[0] ?? 0) < since) startedAt.shift();
      if (startedAt.length >= max) return false;
      startedAt.push(now());
      return true;
    },
    refund() {
      startedAt.pop();
    },
  };
}
