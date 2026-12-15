import { describe, expect, it } from 'vitest';
import type { Evidence } from '../../data-model.ts';
import { SYSTEM_PROGRAM } from '../../sources/solana/index.ts';
import type { TopHoldersResponse } from './coingecko-items.ts';
import {
  concentration,
  HOLDER_LABELS,
  holderItems,
  holderType,
  holderView,
  WALLET_SHARE_WORDS,
} from './holder-types.ts';

/** Real addresses, checked on mainnet: on the curve or off it, and what owns the account there. */
const WALLET = '7oU9nR9VEvFPwvp2PpXo2LQc6A92QRhcUTwhLWT7MsDM';
const WALLET_NO_SOL = 'AH75Bn6QHSt5K2Ad4p1otns3JTwpSJWZTwiwKWNhmnKx';
const POOL = '6qUUCwD9fyRafora8XVmdApQBxCkbUiZTMkcYD47rWsS';
const PDA_WITH_SOL = 'Cfq1ts1iFr1eUWWBm8eFxUzm5R3YA3UvMZznwiShbgZt';
const INCINERATOR = '1nc1nerator11111111111111111111111111111111';
const HELD_IN_ATA = 'BHoBzLYXrV1nh9rc3QFQ5cxyV6VQN38fSkEyX81zNEbt';
const SPL_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const PUMP_AMM = 'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA';

const NO_POOLS = new Set<string>();

// The share without pools read as a share of private wallets only.
describe('the wallet share words', () => {
  it('say that exchange and multisig accounts are still counted', () => {
    expect(WALLET_SHARE_WORDS).toBe(
      'without pools and program accounts (exchange and multisig accounts still counted)',
    );
  });
});

describe('holderType', () => {
  it('reads the type from the pools read and the owner of the account, not from names', () => {
    expect(holderType(POOL, new Set([POOL]), PUMP_AMM)).toBe('pool');
    expect(holderType(POOL, NO_POOLS, PUMP_AMM)).toBe('program');
    expect(holderType(HELD_IN_ATA, NO_POOLS, SPL_2022_PROGRAM)).toBe('program');
    // Off the curve but holding SOL: a multisig vault looks the same, so it stays a wallet.
    expect(holderType(PDA_WITH_SOL, NO_POOLS, SYSTEM_PROGRAM)).toBe('wallet');
    expect(holderType(INCINERATOR, NO_POOLS, null)).toBe('burn');
    expect(holderType(WALLET, NO_POOLS, SYSTEM_PROGRAM)).toBe('wallet');
    expect(holderType(WALLET_NO_SOL, NO_POOLS, null)).toBe('wallet');
  });

  it('says unknown when no account was read, unless the pools read lists the address', () => {
    expect(holderType(WALLET, NO_POOLS, undefined)).toBe('unknown');
    expect(holderType(POOL, new Set([POOL]), undefined)).toBe('pool');
  });
});

const holder = (rank: number, address: string, percentage: number) => ({
  rank,
  address,
  percentage,
});

describe('concentration', () => {
  it('sums the top 10 by rank, and again without the pools, program accounts and burns', () => {
    const wallets = [
      'Hc43GVWipcg5EpCrd6J8tFAnjVYSBrMnD5Wm9xdLVkqD',
      '32AA3LkzUbtLG1UPiRTWFXbnZo6ZoRYwekPBWsyza1CH',
      'DvyVRgJhnh4f9XfKFMEi8uutHujwLjvQR84ecPWwfxjj',
      '7dD5QNHJnrXt2HyFKLLcbu7ogd1VQ7sHxDoKu1SKXTa4',
      'rgdedn4AL4aGPgDjFCJtDGnTyykBrip7sdjzRipvQxQ',
      'CFJr1M2z3SZpQpBMoY3nagpafvS7Uzanq4L7KVXVKi22',
      WALLET_NO_SOL,
    ].map((address, index) => holder(index + 4, address, 1));
    const owners = new Map<string, string | null>([
      [POOL, PUMP_AMM],
      [HELD_IN_ATA, SPL_2022_PROGRAM],
      [WALLET, SYSTEM_PROGRAM],
      [WALLET_NO_SOL, null],
      ...wallets.slice(0, -1).map(({ address }) => [address, SYSTEM_PROGRAM] as const),
    ]);
    const result = concentration(
      [
        holder(11, INCINERATOR, 0.5),
        ...wallets,
        holder(3, HELD_IN_ATA, 1.8296),
        holder(2, WALLET, 4.407),
        holder(1, POOL, 22.2887),
      ],
      new Set([POOL]),
      owners,
    );
    expect(result?.rows.map((row) => row.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(result?.rows.map((row) => row.type).slice(0, 3)).toEqual(['pool', 'wallet', 'program']);
    expect(result?.topPct).toBe(35.5253);
    expect(result?.walletPct).toBe(11.407);
    expect(result?.wallets).toBe(8);
  });

  it('covers the holders listed when there are fewer than 10', () => {
    const result = concentration(
      [holder(1, POOL, 30), holder(2, WALLET, 5)],
      new Set([POOL]),
      new Map([[WALLET, SYSTEM_PROGRAM]]),
    );
    expect(result).toMatchObject({ topPct: 35, walletPct: 5, wallets: 1 });
    expect(result?.rows).toHaveLength(2);
  });

  it('gives a share of zero when every holder is left out', () => {
    const result = concentration(
      [holder(1, POOL, 30), holder(2, INCINERATOR, 5)],
      new Set([POOL]),
      new Map([[INCINERATOR, null]]),
    );
    expect(result).toMatchObject({ topPct: 35, walletPct: 0, wallets: 0 });
  });

  it('states no share without the pools when the type of one holder is unknown', () => {
    const result = concentration(
      [holder(1, POOL, 30), holder(2, WALLET, 5)],
      new Set([POOL]),
      new Map(),
    );
    expect(result?.rows.map((row) => row.type)).toEqual(['pool', 'unknown']);
    expect(result?.topPct).toBe(35);
    expect(result).not.toHaveProperty('walletPct');
    expect(result).not.toHaveProperty('wallets');
  });

  it('gives nothing for an empty list', () => {
    expect(concentration([], NO_POOLS, new Map())).toBeUndefined();
  });
});

const AT = '2026-12-08T11:06:52.791Z';
const READ_AT = '2026-12-13T21:14:08.781Z';

const response = (holders: ReturnType<typeof holder>[]): TopHoldersResponse => ({
  data: { data: { id: 'solana_x', attributes: { last_updated_at: AT, holders } } },
  pageUrl: 'https://www.geckoterminal.com/solana/tokens/x',
  endpoint: '/onchain/networks/solana/tokens/x/top_holders?holders=10',
  fixture: 'top_holders/x.json',
});

const account = (address: string, owner: string | null) => ({
  address,
  owner,
  source: {
    provider: 'solana' as const,
    url: `https://explorer.example.com/account/${address}`,
    endpoint: 'solana:getMultipleAccounts',
    fetchedAt: READ_AT,
  },
});

const numbered = (drafts: ReturnType<typeof holderItems>): Evidence[] =>
  drafts.map((draft, index) => ({ ...draft, id: `e${index + 1}` }));

describe('holderItems', () => {
  it('stores each figure with its source, and the card reads them back', () => {
    const items = numbered(
      holderItems(
        {
          holders: response([holder(1, WALLET, 49.2308), holder(2, INCINERATOR, 2.608)]),
          pools: undefined,
          poolPage: (address) => `https://www.geckoterminal.com/solana/pools/${address}`,
          accounts: [account(WALLET, SYSTEM_PROGRAM), account(INCINERATOR, null)],
        },
        AT,
      ),
    );
    const view = holderView(items);
    expect(view?.rows.map((row) => [row.address.value, row.share?.value, row.type?.value])).toEqual(
      [
        [WALLET, 49.2308, 'wallet'],
        [INCINERATOR, 2.608, 'burn'],
      ],
    );
    expect(view?.rows[0]?.address.source.url).toBe(
      `https://explorer.example.com/account/${WALLET}`,
    );
    expect(view?.rows[0]?.type?.source.fetchedAt).toBe(READ_AT);
    expect(view?.top).toMatchObject({ label: HOLDER_LABELS.topShare(2), value: 51.8388 });
    expect(view?.walletShare?.value).toBe(49.2308);
    expect(view?.wallets?.value).toBe(1);
  });

  it('stores no type and no share without the pools when the account read failed', () => {
    const items = numbered(
      holderItems(
        {
          holders: response([holder(1, WALLET, 49.2308)]),
          pools: undefined,
          poolPage: (address) => address,
          accounts: [],
        },
        AT,
      ),
    );
    const view = holderView(items);
    expect(view?.rows[0]?.type).toBeUndefined();
    expect(view?.top?.value).toBe(49.2308);
    expect(view?.walletShare).toBeUndefined();
    expect(items.every((item) => item.source.provider === 'coingecko')).toBe(true);
  });
});
