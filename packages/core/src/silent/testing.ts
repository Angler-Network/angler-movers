import {
  HOLDERS_COUNT_LABEL,
  HOLDERS_SHARE_LABEL,
  LIQUIDITY_LABEL,
} from '../evidence/coingecko-items.ts';
import type { Evidence } from '../model.ts';
import { LABELS } from './labels.ts';

const AT = '2026-12-08T10:00:00.000Z';
const POOL_PAGE = 'https://www.geckoterminal.com/solana/pools/pool1';
const TOKEN_PAGE = 'https://www.geckoterminal.com/solana/tokens/mint1';
const QUERY = 'https://api.example.com/v1/news?coin=EXA';

type Unit = Evidence['unit'];
type Row = [Evidence['kind'], string, number | string, Unit, 'coingecko' | 'angler', string];

const NEWS: Row[] = [
  [
    'news_check',
    LABELS.newsWindow,
    '2026-12-07T10:00:00.000Z to 2026-12-08T10:00:00.000Z',
    'text',
    'angler',
    QUERY,
  ],
  ['news_check', LABELS.newsCount, 0, 'count', 'angler', QUERY],
];
const POOL: Row[] = [
  ['new_pool', LABELS.poolCreated, '2026-12-08T04:00:00.000Z', 'text', 'coingecko', POOL_PAGE],
];
const LARGE: Row[] = [
  ['large_trades', LABELS.largeThreshold, 1000, 'usd', 'coingecko', POOL_PAGE],
  ['large_trades', LABELS.largeCount, 7, 'count', 'coingecko', POOL_PAGE],
  ['large_trades', LABELS.largeBuyCount, 5, 'count', 'coingecko', POOL_PAGE],
  ['large_trades', LABELS.largeSellCount, 2, 'count', 'coingecko', POOL_PAGE],
  ['large_trades', LABELS.largeBuyUsd, 21_000, 'usd', 'coingecko', POOL_PAGE],
  ['large_trades', LABELS.largeSellUsd, 4_000, 'usd', 'coingecko', POOL_PAGE],
  ['large_trades', LABELS.largeFirst, '2026-12-08T09:01:00.000Z', 'text', 'coingecko', POOL_PAGE],
  ['large_trades', LABELS.largeLast, '2026-12-08T09:50:00.000Z', 'text', 'coingecko', POOL_PAGE],
  ['large_trades', LABELS.largeCovers, 'no', 'text', 'coingecko', POOL_PAGE],
];
const holders = (share: number): Row[] => [
  ['holders', HOLDERS_COUNT_LABEL, 10, 'count', 'coingecko', TOKEN_PAGE],
  ['holders', HOLDERS_SHARE_LABEL, share, 'pct', 'coingecko', TOKEN_PAGE],
];
const LIQUIDITY: Row[] = [['liquidity', LIQUIDITY_LABEL, 250_000, 'usd', 'coingecko', POOL_PAGE]];

export interface Parts {
  news?: boolean;
  pool?: boolean;
  large?: boolean;
  holderShare?: number;
  liquidity?: boolean;
}

/** Evidence of a silent move, numbered e1..eN, with only the parts asked for. */
export function silentEvidence({
  news = true,
  pool = true,
  large = true,
  holderShare,
  liquidity = true,
}: Parts = {}): Evidence[] {
  const rows = [
    ...(news ? NEWS : []),
    ...(pool ? POOL : []),
    ...(large ? LARGE : []),
    ...(holderShare === undefined ? [] : holders(holderShare)),
    ...(liquidity ? LIQUIDITY : []),
  ];
  return rows.map(([kind, label, value, unit, provider, url], index) => ({
    id: `e${index + 1}`,
    kind,
    label,
    value,
    unit,
    source: { provider, url, endpoint: '/x', fetchedAt: AT },
  }));
}
