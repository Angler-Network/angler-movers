export type PreviewState =
  | { status: 'idle' }
  | { status: 'error'; message: string }
  | {
      status: 'done';
      tokens: { symbol: string; name: string }[];
      /** Mints that are not a Coingecko coin: shown as a count, never followed. */
      uncovered: number;
      /** Mints past the lookup limit, and mints Coingecko limited. */
      notLooked: number;
    };

export const idle: PreviewState = { status: 'idle' };
