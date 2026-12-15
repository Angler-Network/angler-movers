import type { Evidence, Source } from '@angler-movers/core';
import { formatAddress, formatPeriod, formatTime, holderView, PROVIDER_NAMES } from '../../core.ts';
import { MS_PER_SEC } from '../../lib/format/time.ts';

/** What the address a source was read for is: a pool, a token mint, an account of one kind, or a transaction. */
export type SubjectRole = 'pool' | 'token' | 'wallet' | 'program' | 'burn' | 'tx';

/** Which time a chip states: the data range it holds, the range asked for, or when it was published or read. */
export type WindowKind = 'trades' | 'candles' | 'asked' | 'published' | 'read';

/** Why a read holds less than it asked for, when the stored figures show it. */
export type CutReason = 'page limit' | 'index lag';

export interface SourceChip {
  key: string;
  provider: string;
  /** The stored route with its query: the title of the chip. */
  endpoint: string;
  /** The route without its query, its addresses shortened and its middle cut when it is long. */
  route: string;
  /** The exact query as public JSON when a no-key API serves the route, else the source page. */
  href: string;
  /** The source page, when `href` is the JSON query. */
  page?: string;
  subject?: { role: SubjectRole; address: string; short: string };
  window: { kind: WindowKind; text: string };
  /** Set only when a stored figure of this source says the data does not cover what it describes. */
  partial?: { reason?: CutReason };
  figures: number;
}

const ROUTE_MAX = 60;
const ONCHAIN = '/onchain';
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,}$/;

/**
 * The onchain routes the public GeckoTerminal API answers without a key, checked one by one. The
 * trades range and the top holders are paid CoinGecko routes: the public API refuses them.
 */
const PUBLIC_ONCHAIN_ROUTE =
  /^\/networks\/[^/]+\/(?:pools\/[^/]+(?:\/ohlcv\/[a-z]+|\/trades)?|tokens\/[^/]+(?:\/pools)?)$/;

/** Stored figures that hold the range a read covers, by the start of their label. */
const RANGE_LABELS: readonly [string, WindowKind][] = [
  ['Range the trade data is complete for', 'trades'],
  ['Time range of the trades read', 'trades'],
  ['Candles used after publication', 'candles'],
  ['Time range of the candles', 'candles'],
];
const PERIOD_SEPARATOR = ' to ';

/** A long text cut in its middle, so both ends stay readable. */
export function middleShortened(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = Math.ceil((max - 1) / 2);
  return `${text.slice(0, head)}…${text.slice(text.length - (max - 1 - head))}`;
}

const pathOf = (endpoint: string) => endpoint.split('?')[0] ?? endpoint;

function queryOf(endpoint: string): URLSearchParams {
  const at = endpoint.indexOf('?');
  return new URLSearchParams(at < 0 ? '' : endpoint.slice(at + 1));
}

/** The route as shown: no query, each address shortened. */
const shownRoute = (endpoint: string) =>
  middleShortened(
    pathOf(endpoint)
      .split('/')
      .map((part) => (ADDRESS.test(part) ? formatAddress(part) : part))
      .join('/'),
    ROUTE_MAX,
  );

const SEGMENT_ROLE: Record<string, SubjectRole> = {
  pools: 'pool',
  tokens: 'token',
  token: 'token',
  account: 'wallet',
  tx: 'tx',
};

/** The holder types that name an account better than "wallet": the holder card shows the same type. */
const HOLDER_ROLE: Record<string, SubjectRole> = { pool: 'pool', program: 'program', burn: 'burn' };

/** The role of each top holder the note typed as other than a wallet, by its address. */
function holderRoles(evidence: readonly Evidence[]): Map<string, SubjectRole> {
  const roles = new Map<string, SubjectRole>();
  for (const { address, type } of holderView(evidence)?.rows ?? []) {
    const role = HOLDER_ROLE[String(type?.value)];
    if (role) roles.set(String(address.value), role);
  }
  return roles;
}

/** The first address in a path that follows a segment naming what it is. */
function subjectIn(path: string): SourceChip['subject'] {
  const parts = path.split('/');
  for (const [index, part] of parts.entries()) {
    const role = SEGMENT_ROLE[part];
    const address = parts[index + 1];
    if (role && address && ADDRESS.test(address)) {
      return { role, address, short: formatAddress(address) };
    }
  }
  return undefined;
}

function urlPath(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return '';
  }
}

/** The endpoint as public JSON, when the public API serves the route; a parameter that could hold a key is dropped. */
function publicQuery(source: Source, geckoTerminalApiUrl: string): string | undefined {
  if (source.provider !== 'coingecko' || !source.endpoint.startsWith(`${ONCHAIN}/`)) return;
  const route = pathOf(source.endpoint).slice(ONCHAIN.length);
  if (!PUBLIC_ONCHAIN_ROUTE.test(route)) return;
  const query = queryOf(source.endpoint);
  for (const name of [...query.keys()]) if (/key/i.test(name)) query.delete(name);
  const search = query.toString();
  return `${geckoTerminalApiUrl}${route}${search ? `?${search}` : ''}`;
}

/** `from` and `to` of a range route, in epoch seconds. */
function askedRange(endpoint: string): { fromMs: number; toMs: number } | undefined {
  const query = queryOf(endpoint);
  const from = Number(query.get('from'));
  const to = Number(query.get('to'));
  if (!query.has('from') || !query.has('to') || !Number.isFinite(from) || !Number.isFinite(to)) {
    return undefined;
  }
  return { fromMs: from * MS_PER_SEC, toMs: to * MS_PER_SEC };
}

function periodMs(value: string): { fromMs: number; toMs: number } | undefined {
  const [from, to] = value.split(PERIOD_SEPARATOR).map((part) => Date.parse(part));
  if (from === undefined || to === undefined || Number.isNaN(from) || Number.isNaN(to)) return;
  return { fromMs: from, toMs: to };
}

const isoOfMs = (ms: number) => new Date(ms).toISOString();

function storedRange(items: readonly Evidence[]) {
  for (const [prefix, kind] of RANGE_LABELS) {
    const item = items.find(
      (entry) =>
        entry.unit === 'period' &&
        typeof entry.value === 'string' &&
        entry.label.startsWith(prefix),
    );
    if (item) return { kind, value: String(item.value) };
  }
  return undefined;
}

function windowOf(source: Source, items: readonly Evidence[]): SourceChip['window'] {
  const stored = storedRange(items);
  if (stored) return { kind: stored.kind, text: formatPeriod(stored.value) };
  const asked = askedRange(source.endpoint);
  if (asked) {
    return {
      kind: 'asked',
      text: formatPeriod(`${isoOfMs(asked.fromMs)}${PERIOD_SEPARATOR}${isoOfMs(asked.toMs)}`),
    };
  }
  if (source.publishedAt) return { kind: 'published', text: formatTime(source.publishedAt) };
  return { kind: 'read', text: formatTime(source.fetchedAt) };
}

/**
 * A read is partial only where a stored figure says its data does not cover the whole window or
 * baseline. The reason comes from the range the data holds against the range the route asked for:
 * a later start is the page limit of a busy pool (the newest trades come first), an earlier end is
 * the index lag of fresh news.
 */
function partialOf(source: Source, items: readonly Evidence[]): SourceChip['partial'] {
  const cut = items.some((item) => item.label.includes('covers the whole') && item.value === 'no');
  if (!cut) return undefined;
  const asked = askedRange(source.endpoint);
  const stored = storedRange(items);
  const held = stored?.kind === 'trades' ? periodMs(stored.value) : undefined;
  if (!asked || !held) return {};
  if (held.fromMs - asked.fromMs >= MS_PER_SEC) return { reason: 'page limit' };
  if (asked.toMs - held.toMs >= MS_PER_SEC) return { reason: 'index lag' };
  return {};
}

/**
 * One chip per read behind a note's figures: the same route and page is one source, in the order
 * the figures first cite it.
 */
export function sourceChips(
  evidence: readonly Evidence[],
  { geckoTerminalApiUrl }: { geckoTerminalApiUrl: string },
): SourceChip[] {
  const roles = holderRoles(evidence);
  const groups = new Map<string, Evidence[]>();
  for (const item of evidence) {
    const key = `${item.source.endpoint}|${item.source.url}`;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups].flatMap(([key, items]) => {
    const first = items[0];
    if (!first) return [];
    const { source } = first;
    const query = publicQuery(source, geckoTerminalApiUrl);
    // The page names what the figures are about: one pool of the token's pool list, not the token.
    const read = subjectIn(urlPath(source.url)) ?? subjectIn(pathOf(source.endpoint));
    // An account read is a wallet unless the note typed that holder as a pool, a program or a burn address.
    const typed = read?.role === 'wallet' ? roles.get(read.address) : undefined;
    const subject = read && typed ? { ...read, role: typed } : read;
    const partial = partialOf(source, items);
    return [
      {
        key,
        provider: PROVIDER_NAMES[source.provider],
        endpoint: source.endpoint,
        route: shownRoute(source.endpoint),
        href: query ?? source.url,
        ...(query && { page: source.url }),
        ...(subject && { subject }),
        window: windowOf(source, items),
        ...(partial && { partial }),
        figures: items.length,
      },
    ];
  });
}
