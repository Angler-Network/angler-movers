import type { Evidence } from '../../data-model.ts';
import { type HolderAccount, isOnCurve, SYSTEM_PROGRAM } from '../../sources/solana/index.ts';
import { type EvidenceDraft, entry } from '../collect/draft.ts';
import type { PoolsResponse, TopHoldersResponse } from './coingecko-items.ts';
import { sourceOf } from './source.ts';

/** The kind of the items below. The agent shows them in a card of its own; the model never sees them. */
export const HOLDER_KIND = 'top_holders' as const;

/** The holders the concentration covers, as CoinGecko's own `top_10` share of a token does. */
export const TOP_HOLDERS = 10;

/** CoinGecko sends the shares with four decimals; a sum of floats keeps no more than that. */
const PCT_DECIMALS = 4;

/**
 * What the account at a holder address is, from data the agent read, never from a list of names:
 * - `pool`: the address of a pool CoinGecko lists for the token.
 * - `program`: an account a program other than the System Program owns: a pool, a vault, a token
 *   account, the state of a program.
 * - `burn`: an address off the ed25519 curve that holds no account at all: no private key exists
 *   for it and no program keeps anything there.
 * - `wallet`: an account the System Program owns, or an address on the curve with no account (a
 *   wallet with no SOL). Exchange wallets, multisig vaults and the signing address of a pool that
 *   CoinGecko does not list are wallets too: the owner data does not tell them apart. An address off
 *   the curve that holds SOL is one of those: excluding it would hide a team's multisig.
 * - `unknown`: no account was read for the address.
 */
export type HolderType = 'pool' | 'program' | 'burn' | 'wallet' | 'unknown';

/** The types left out of the share "without pools and program accounts". */
const LEFT_OUT: ReadonlySet<HolderType> = new Set(['pool', 'program', 'burn']);

/**
 * The words after the wallet share on the card. The owner data does not tell an exchange wallet or a
 * multisig vault from a wallet, so the share still holds them and says so.
 */
export const WALLET_SHARE_WORDS =
  'without pools and program accounts (exchange and multisig accounts still counted)';

/** `owner`: the owner program of the account at the address, `null` for no account, `undefined` when not read. */
export function holderType(
  address: string,
  pools: ReadonlySet<string>,
  owner: string | null | undefined,
): HolderType {
  if (pools.has(address)) return 'pool';
  if (owner === undefined) return 'unknown';
  if (owner !== null && owner !== SYSTEM_PROGRAM) return 'program';
  return owner === null && !isOnCurve(address) ? 'burn' : 'wallet';
}

export type HolderRow = { rank: number; address: string; sharePct: number; type: HolderType };

export type Concentration = {
  rows: HolderRow[];
  /** The share of the supply the listed holders hold, at most `TOP_HOLDERS` of them. */
  topPct: number;
  /** The share the wallets among them hold; absent when the type of one of them is unknown. */
  walletPct?: number;
  wallets?: number;
};

const sum = (rows: readonly HolderRow[]): number =>
  Number(rows.reduce((total, row) => total + row.sharePct, 0).toFixed(PCT_DECIMALS));

/**
 * The largest holders by rank, each with its type, their share of the supply, and the share of the
 * wallets among them. With one type unknown there is no share without the pools: it would be a guess.
 * None when the list is empty.
 */
export function concentration(
  holders: readonly { rank: number; address: string; percentage: number }[],
  pools: ReadonlySet<string>,
  owners: ReadonlyMap<string, string | null>,
): Concentration | undefined {
  const top = [...holders].sort((a, b) => a.rank - b.rank).slice(0, TOP_HOLDERS);
  if (top.length === 0) return undefined;
  const rows = top.map(({ rank, address, percentage }) => ({
    rank,
    address,
    sharePct: percentage,
    type: holderType(address, pools, owners.get(address)),
  }));
  if (rows.some((row) => row.type === 'unknown')) return { rows, topPct: sum(rows) };
  const wallets = rows.filter((row) => !LEFT_OUT.has(row.type));
  return { rows, topPct: sum(rows), walletPct: sum(wallets), wallets: wallets.length };
}

/** The labels of the items, so the web view finds each one again. */
export const HOLDER_LABELS = {
  address: (rank: number) => `Holder ${rank}: address`,
  share: (rank: number) => `Holder ${rank}: share of the supply`,
  type: (rank: number) => `Holder ${rank}: account type`,
  topShare: (count: number) => `Share of the supply held by the top ${count} holders`,
  walletShare: (count: number) =>
    `Share of the supply held by the wallets among the top ${count} holders`,
  wallets: (count: number) => `Wallets among the top ${count} holders`,
} as const;

export type HolderReads = {
  holders: TopHoldersResponse;
  /** The pools of the token; a holder is a pool only when this read lists it. */
  pools: PoolsResponse | undefined;
  poolPage: (address: string) => string;
  accounts: readonly HolderAccount[];
};

/**
 * The items of the holder card. The address links the explorer page of its account when the
 * account was read; a pool type links the CoinGecko pool page that lists it; the other types link
 * the explorer page where the owner program shows. Shares come from CoinGecko's list.
 */
export function holderItems(reads: HolderReads, at: string): EvidenceDraft[] {
  const { holders, pools, poolPage, accounts } = reads;
  const poolAddresses = new Set(pools?.data.data.map((pool) => pool.attributes.address));
  const byAddress = new Map(accounts.map((account) => [account.address, account]));
  const owners = new Map(accounts.map(({ address, owner }) => [address, owner]));
  const held = concentration(holders.data.data.attributes.holders, poolAddresses, owners);
  if (!held) return [];
  const listed = sourceOf(holders, at);
  const count = held.rows.length;
  return [
    ...held.rows.flatMap(({ rank, address, sharePct, type }) => {
      const account = byAddress.get(address)?.source;
      const typeSource =
        type === 'pool' && pools ? sourceOf(pools, at, poolPage(address)) : account;
      return [
        ...entry(HOLDER_KIND, HOLDER_LABELS.address(rank), address, 'address', account ?? listed),
        ...entry(HOLDER_KIND, HOLDER_LABELS.share(rank), sharePct, 'pct', listed),
        ...(type === 'unknown' || !typeSource
          ? []
          : entry(HOLDER_KIND, HOLDER_LABELS.type(rank), type, 'text', typeSource)),
      ];
    }),
    ...entry(HOLDER_KIND, HOLDER_LABELS.topShare(count), held.topPct, 'pct', listed),
    ...(held.walletPct === undefined || held.wallets === undefined
      ? []
      : [
          ...entry(HOLDER_KIND, HOLDER_LABELS.walletShare(count), held.walletPct, 'pct', listed),
          ...entry(HOLDER_KIND, HOLDER_LABELS.wallets(count), held.wallets, 'count', listed),
        ]),
  ];
}

export type HolderView = {
  rows: {
    rank: number;
    address: Evidence;
    share: Evidence | undefined;
    type: Evidence | undefined;
  }[];
  top: Evidence | undefined;
  walletShare: Evidence | undefined;
  wallets: Evidence | undefined;
};

const ROW_LABEL = /^Holder (\d+): address$/;

/** The holder items of a stored note, as the card shows them; none when the note has none. */
export function holderView(evidence: readonly Evidence[]): HolderView | undefined {
  const items = evidence.filter((item) => item.kind === HOLDER_KIND);
  const byLabel = new Map(items.map((item) => [item.label, item]));
  const rows = items.flatMap((item) => {
    const rank = Number(ROW_LABEL.exec(item.label)?.[1]);
    if (!Number.isInteger(rank)) return [];
    return [
      {
        rank,
        address: item,
        share: byLabel.get(HOLDER_LABELS.share(rank)),
        type: byLabel.get(HOLDER_LABELS.type(rank)),
      },
    ];
  });
  if (rows.length === 0) return undefined;
  const count = rows.length;
  return {
    rows: rows.sort((a, b) => a.rank - b.rank),
    top: byLabel.get(HOLDER_LABELS.topShare(count)),
    walletShare: byLabel.get(HOLDER_LABELS.walletShare(count)),
    wallets: byLabel.get(HOLDER_LABELS.wallets(count)),
  };
}
