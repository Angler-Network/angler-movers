import { type Evidence, NOTE_FORMATS, type Note } from '@angler-movers/core';

const MINT = 'Mint1111111111111111111111111111111111111111';
const PAGE = 'https://www.coingecko.com/en/coins/example-token';
const FETCHED_AT = '2026-12-08T10:00:00.000Z';

export const CHANGE: Evidence = {
  id: 'e1',
  kind: 'price_change',
  label: 'Price change of the top pool over the window',
  value: 23.4,
  unit: 'pct',
  source: { provider: 'coingecko', url: PAGE, endpoint: '/coins/markets', fetchedAt: FETCHED_AT },
};

export function buildNote(headline = 'Example Token rose {e1}', evidence = [CHANGE]): Note {
  return {
    id: 'n1',
    move: {
      token: { symbol: 'EXMPL', name: 'Example Token', mint: MINT },
      trigger: 'gainers_losers',
      changePct: 23.4,
      window: '24h',
      detectedAt: FETCHED_AT,
    },
    draft: {
      headline,
      sentences: [{ text: 'The price changed {e1} in a day.', evidence: ['e1'] }],
    },
    evidence,
    format: NOTE_FORMATS.move,
    createdAt: FETCHED_AT,
    demo: true,
  };
}

export { PAGE };
