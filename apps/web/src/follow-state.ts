export type FollowState =
  | { status: 'idle' }
  | { status: 'error'; message: string }
  | {
      status: 'done';
      followed: { symbol: string; name: string }[];
      /** Mints that are not a Coingecko coin: shown as a count, never followed. */
      uncovered: number;
      /** Mints past the lookup limit. */
      skipped: number;
    };

export const idle: FollowState = { status: 'idle' };
