import { z } from 'zod';
import { csvList } from '../../config/env-schema.ts';
import { base58Address } from '../../util/address.ts';

/** Env variables of the Solana reader, the explorer links and the wallet follow. */
export const solanaEnvShape = {
  SOLANA_RPC_URL: z.httpUrl().default('https://api.mainnet-beta.solana.com'),
  // A read the node rate-limits (HTTP 429), refuses for a moment or drops is sent once more after this wait; 0 sends it once.
  SOLANA_RPC_RETRY_MS: z.coerce.number().int().min(0).max(30_000).default(2_000),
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
  // The agent writes the SHA-256 of each Who knew note in a Solana memo (SPL Memo) when it holds a key: the base58 secret key
  // (64 bytes) of a wallet that pays the fee, 5000 lamports a memo. Empty turns it off. Use a wallet that holds nothing else.
  NOTE_COMMIT_SECRET_KEY: z.string().default(''),
  // The node the memo is sent through; the node of SOLANA_RPC_URL when empty. The cluster names the explorer link
  // ('' mainnet, or devnet, testnet).
  NOTE_COMMIT_RPC_URL: z.union([z.literal(''), z.httpUrl()]).default(''),
  NOTE_COMMIT_CLUSTER: z.enum(['', 'devnet', 'testnet']).default(''),
  // At most this many memos in one hour: past it a note is stored with no record on chain.
  NOTE_COMMIT_MAX_PER_HOUR: z.coerce.number().int().min(0).max(1000).default(30),
  NOTE_COMMIT_CONFIRM_WAIT_SEC: z.coerce.number().int().min(1).max(120).default(30),
  WEB_WALLET_COOLDOWN_SEC: z.coerce.number().int().min(0).max(3600).default(20),
};

type SolanaEnv = z.infer<z.ZodObject<typeof solanaEnvShape>>;

export function buildSolanaConfig(env: SolanaEnv) {
  return {
    solana: {
      rpcUrl: env.SOLANA_RPC_URL,
      rpcRetryMs: env.SOLANA_RPC_RETRY_MS,
      explorerUrl: env.SOLANA_EXPLORER_URL,
      explorerTokenPath: env.SOLANA_EXPLORER_TOKEN_PATH,
      explorerAccountPath: env.SOLANA_EXPLORER_ACCOUNT_PATH,
      explorerTxPath: env.SOLANA_EXPLORER_TX_PATH,
      tokenProgramIds: env.SOLANA_TOKEN_PROGRAM_IDS,
    },
    noteCommit: {
      secretKey: env.NOTE_COMMIT_SECRET_KEY,
      rpcUrl: env.NOTE_COMMIT_RPC_URL || env.SOLANA_RPC_URL,
      cluster: env.NOTE_COMMIT_CLUSTER,
      maxPerHour: env.NOTE_COMMIT_MAX_PER_HOUR,
      confirmWaitSec: env.NOTE_COMMIT_CONFIRM_WAIT_SEC,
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
