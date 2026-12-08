import type { Source } from '../../model.ts';
import type { Holder, Holders, RawMint, TokenFacts } from './schema.ts';

/** Percent with four decimals, computed on integers so a large supply loses nothing. */
const PCT_SCALE = 10_000n;
const PCT_DIVISOR = Number(PCT_SCALE);

/** `null` when the supply is zero: 0 would read as "no concentration". */
export function sharePct(amount: string, supply: string): number | null {
  const total = BigInt(supply);
  if (total === 0n) return null;
  return Number((BigInt(amount) * 100n * PCT_SCALE) / total) / PCT_DIVISOR;
}

/** Base units to a whole-token decimal string, with no float in between. */
export function formatUnits(amount: string, decimals: number): string {
  const digits = BigInt(amount)
    .toString()
    .padStart(decimals + 1, '0');
  const whole = digits.slice(0, digits.length - decimals);
  const fraction = digits.slice(digits.length - decimals).replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole;
}

/** The token page of an explorer. `tokenPath` is a path under the base, which may itself have a path. */
export function tokenPageUrl(explorerUrl: string, tokenPath: string, mint: string): string {
  const base = explorerUrl.replace(/\/+$/, '');
  const path = tokenPath.replace(/^\/+|\/+$/g, '');
  return new URL(`${base}/${path}/${mint}`).toString();
}

export type ExplorerLinks = { url: string; tokenPath: string };

export function buildFacts(mint: string, raw: RawMint, explorer: ExplorerLinks): TokenFacts {
  const mintInfo = raw.account.value?.data.parsed.info;
  if (!mintInfo) throw new Error(`${mint} is not a mint account`);
  const { supply, decimals } = mintInfo;
  const page = tokenPageUrl(explorer.url, explorer.tokenPath, mint);
  const source = (endpoint: string): Source => ({
    provider: 'solana',
    url: page,
    endpoint: `solana:${endpoint}`,
    fetchedAt: raw.fetchedAt,
  });
  const accountSource = source('getAccountInfo');
  return {
    mint,
    decimals: { value: decimals, source: accountSource },
    supply: { value: formatUnits(supply, decimals), source: accountSource },
    mintAuthority: { value: mintInfo.mintAuthority, source: accountSource },
    freezeAuthority: { value: mintInfo.freezeAuthority, source: accountSource },
    holders: buildHolders(raw, supply, decimals, source('getTokenLargestAccounts')),
  };
}

function buildHolders(raw: RawMint, supply: string, decimals: number, source: Source): Holders {
  if (raw.holders.status === 'unavailable') {
    return { status: 'unavailable', reason: raw.holders.reason };
  }
  const accounts = raw.holders.largest.value;
  const topHolders: Holder[] = accounts.map((a) => ({
    address: a.address,
    amount: formatUnits(a.amount, decimals),
    sharePct: sharePct(a.amount, supply),
  }));
  const held = accounts.reduce((sum, a) => sum + BigInt(a.amount), 0n);
  return {
    status: 'ok',
    topHolders: { value: topHolders, source },
    topHoldersSharePct: { value: sharePct(held.toString(), supply), source },
  };
}
