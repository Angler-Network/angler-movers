import type { Evidence } from '../data-model.ts';
import { LIQUIDITY_LABEL } from '../evidence/items/coingecko-items.ts';
import { LABELS } from '../evidence/silent/labels.ts';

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
    'period',
    'angler',
    QUERY,
  ],
  ['news_check', LABELS.newsCount, 0, 'count', 'angler', QUERY],
];
const UNREAD: Row[] = [
  ['news_check', LABELS.feedRead, 'no', 'text', 'angler', QUERY],
  [
    'news_check',
    LABELS.feedUnreadReason,
    'Angler is not answering (HTTP 500). Run again later.',
    'text',
    'angler',
    QUERY,
  ],
];
const POOL: Row[] = [
  ['new_pool', LABELS.poolCreated, '2026-12-08T04:00:00.000Z', 'time', 'coingecko', POOL_PAGE],
  ['new_pool', LABELS.poolReserve, 42_400, 'usd', 'coingecko', POOL_PAGE],
];
const LARGE: Row[] = [
  ['large_trades', LABELS.largeThreshold, 1000, 'usd', 'coingecko', POOL_PAGE],
  ['large_trades', LABELS.largeCount, 7, 'count', 'coingecko', POOL_PAGE],
  ['large_trades', LABELS.largeBuyCount, 5, 'count', 'coingecko', POOL_PAGE],
  ['large_trades', LABELS.largeSellCount, 2, 'count', 'coingecko', POOL_PAGE],
  ['large_trades', LABELS.largeBuyUsd, 21_000, 'usd', 'coingecko', POOL_PAGE],
  ['large_trades', LABELS.largeSellUsd, 4_000, 'usd', 'coingecko', POOL_PAGE],
  ['large_trades', LABELS.largeFirst, '2026-12-08T09:01:00.000Z', 'time', 'coingecko', POOL_PAGE],
  ['large_trades', LABELS.largeLast, '2026-12-08T09:50:00.000Z', 'time', 'coingecko', POOL_PAGE],
  ['large_trades', LABELS.largeCovers, 'no', 'text', 'coingecko', POOL_PAGE],
];
const holders = (share: number): Row[] => [
  ['holder_concentration', LABELS.holdersCount, 10, 'count', 'coingecko', TOKEN_PAGE],
  ['holder_concentration', LABELS.holdersShare, share, 'pct', 'coingecko', TOKEN_PAGE],
];
const LIQUIDITY: Row[] = [['liquidity', LIQUIDITY_LABEL, 250_000, 'usd', 'coingecko', POOL_PAGE]];

const ARTICLE: Row[] = [
  ['news', 'News headline', 'A headline', 'text', 'angler', 'https://news.example.com/a'],
];

export interface Parts {
  news?: boolean;
  /** The Angler feed could not be read: the item that says so instead of the check. */
  unread?: boolean;
  pool?: boolean;
  large?: boolean;
  holderShare?: number;
  /** A news item of the move: the evidence of a token that is not silent. */
  withNews?: boolean;
  /** The large-trades data covers the whole window of the move. */
  covers?: boolean;
  liquidity?: boolean;
}

/** Evidence of a silent move, numbered e1..eN, with only the parts asked for. */
export function silentEvidence({
  news = true,
  unread = false,
  pool = true,
  large = true,
  holderShare,
  liquidity = true,
  withNews = false,
  covers = false,
}: Parts = {}): Evidence[] {
  const rows = [
    ...(news ? NEWS : []),
    ...(unread ? UNREAD : []),
    ...(pool ? POOL : []),
    ...(large ? LARGE : []),
    ...(holderShare === undefined ? [] : holders(holderShare)),
    ...(liquidity ? LIQUIDITY : []),
    ...(withNews ? ARTICLE : []),
  ];
  return rows.map(([kind, label, value, unit, provider, url], index) => ({
    id: `e${index + 1}`,
    kind,
    label,
    value: label === LABELS.largeCovers && covers ? 'yes' : value,
    unit,
    source: { provider, url, endpoint: '/x', fetchedAt: AT },
  }));
}
