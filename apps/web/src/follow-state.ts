export type PreviewState =
  | { status: 'idle' }
  | { status: 'error'; message: string }
  | {
      status: 'done';
      tokens: { symbol: string; name: string; mint: string }[];
      /** Mints that are not a CoinGecko coin: shown as a count, never followed. */
      uncovered: number;
      /** Mints past the lookup limit, and mints CoinGecko limited. */
      notLooked: number;
      /** What the page says about the result, worded here because the page is a client component. */
      headline: string;
      uncoveredText: string | undefined;
      notLookedText: string | undefined;
    };

export const idle: PreviewState = { status: 'idle' };
