import type { Evidence, Move } from '../data-model.ts';

/** Synthetic evidence for unit tests, shaped by evidenceSchema. Not a real token. */

const FETCHED_AT = '2026-12-08T10:00:00.000Z';
const PAGE = 'https://www.coingecko.com/en/coins/example-token';
const MINT = 'Mint1111111111111111111111111111111111111111';

type Provider = Evidence['source']['provider'];

function item(
  id: string,
  kind: Evidence['kind'],
  label: string,
  value: number | string,
  unit: Evidence['unit'],
  provider: Provider,
  url: string,
  endpoint: string,
): Evidence {
  return {
    id,
    kind,
    label,
    value,
    unit,
    source: { provider, url, endpoint, fetchedAt: FETCHED_AT },
  };
}

export const EVIDENCE: Evidence[] = [
  item(
    'e1',
    'price_change',
    'Price change of the top pool over the window',
    23.4,
    'pct',
    'coingecko',
    PAGE,
    '/coins/markets',
  ),
  item('e2', 'price', 'Price', 0.00002314, 'usd', 'coingecko', PAGE, '/simple/price'),
  item('e3', 'volume', 'Trading volume', 187_500_000, 'usd', 'coingecko', PAGE, '/coins/markets'),
  item('e4', 'liquidity', 'Pool liquidity', 12_400_000, 'usd', 'coingecko', PAGE, '/onchain/pools'),
  item('e5', 'market_cap', 'Market cap', 1_620_000_000, 'usd', 'coingecko', PAGE, '/coins/markets'),
  item(
    'e6',
    'authority',
    'Mint authority',
    'revoked',
    'text',
    'solana',
    `https://solscan.io/token/${MINT}`,
    'getAccountInfo',
  ),
  item(
    'e7',
    'news',
    'News headline',
    'Example token lists on a new exchange',
    'text',
    'angler',
    'https://news.example.com/story',
    '/v1/news',
  ),
];

export const MOVE: Move = {
  token: { symbol: 'EXMPL', name: 'Example Token', mint: MINT },
  trigger: 'gainers_losers',
  changePct: 23.4,
  window: '24h',
  detectedAt: FETCHED_AT,
};
