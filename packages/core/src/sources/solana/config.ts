import { z } from 'zod';
import { base58Address } from '../../address.ts';
import { csvList } from '../../env-schema.ts';

/** Env variables of the Solana reader, the explorer links and the wallet follow. */
export const solanaEnvShape = {
  SOLANA_RPC_URL: z.httpUrl().default('https://api.mainnet-beta.solana.com'),
  SOLANA_EXPLORER_URL: z.httpUrl().default('https://solscan.io'),
  SOLANA_EXPLORER_TOKEN_PATH: z.string().min(1).default('/token/'),
  SOLANA_EXPLORER_ACCOUNT_PATH: z.string().min(1).default('/account/'),
  SOLANA_EXPLORER_TX_PATH: z.string().min(1).default('/tx/'),
  SOLANA_TOKEN_PROGRAM_IDS: csvList(
    'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA,TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
  ).pipe(z.array(base58Address).min(1)),
  WALLET_MAX_MINTS: z.coerce.number().int().min(1).max(1000).default(200),
  WEB_WALLET_MAX_ACCOUNTS: z.coerce.number().int().min(1).max(100_000).default(10_000),
  WEB_WALLET_MAX_LOOKUPS: z.coerce.number().int().min(2).max(1000).default(80),
  WEB_WALLET_COOLDOWN_SEC: z.coerce.number().int().min(0).max(3600).default(20),
};

type SolanaEnv = z.infer<z.ZodObject<typeof solanaEnvShape>>;

export function buildSolanaConfig(env: SolanaEnv) {
  return {
    solana: {
      rpcUrl: env.SOLANA_RPC_URL,
      explorerUrl: env.SOLANA_EXPLORER_URL,
      explorerTokenPath: env.SOLANA_EXPLORER_TOKEN_PATH,
      explorerAccountPath: env.SOLANA_EXPLORER_ACCOUNT_PATH,
      explorerTxPath: env.SOLANA_EXPLORER_TX_PATH,
      tokenProgramIds: env.SOLANA_TOKEN_PROGRAM_IDS,
    },
    wallet: {
      maxMints: env.WALLET_MAX_MINTS,
      followedFile: 'followed-wallets.json',
      web: {
        maxAccounts: env.WEB_WALLET_MAX_ACCOUNTS,
        maxLookups: env.WEB_WALLET_MAX_LOOKUPS,
        cooldownSec: env.WEB_WALLET_COOLDOWN_SEC,
      },
    },
  } as const;
}
