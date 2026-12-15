import type { Source } from '../../../data-model.ts';
import { withoutTrailingSlash } from '../../../util/net/url.ts';
import type { RawMint, TokenFacts } from '../schema.ts';

/** Base units to a whole-token decimal string, with no float in between. */
export function formatUnits(amount: string, decimals: number): string {
  const digits = BigInt(amount)
    .toString()
    .padStart(decimals + 1, '0');
  const whole = digits.slice(0, digits.length - decimals);
  const fraction = digits.slice(digits.length - decimals).replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole;
}

/** A page of an explorer (token, account or transaction). `path` is under the base, which may itself have a path. */
export function explorerPageUrl(explorerUrl: string, path: string, id: string): string {
  const base = withoutTrailingSlash(explorerUrl);
  const segments = path.replace(/^\/+|\/+$/g, '');
  return new URL(`${base}/${segments}/${id}`).toString();
}

export type ExplorerLinks = { url: string; tokenPath: string; accountPath: string };

export function buildFacts(mint: string, raw: RawMint, explorer: ExplorerLinks): TokenFacts {
  const mintInfo = raw.account.value?.data.parsed.info;
  if (!mintInfo) throw new Error(`${mint} is not a mint account`);
  const { supply, decimals } = mintInfo;
  const page = explorerPageUrl(explorer.url, explorer.tokenPath, mint);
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
  };
}
