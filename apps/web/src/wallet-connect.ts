import { getWallets } from '@wallet-standard/app';
import {
  StandardConnect,
  type StandardConnectFeature,
  StandardDisconnect,
  type StandardDisconnectFeature,
} from '@wallet-standard/features';

const SOLANA_CHAIN_PREFIX = 'solana:';

export type Connected = { address: string } | { error: string };

/**
 * Asks the browser's wallet for the address of an account, through the Wallet Standard. It is read
 * only: it asks to connect, takes the address, disconnects, and never asks for a signature or a
 * transaction. The page then reads the holdings of that public address as it does for a pasted one.
 */
export async function connectWallet(): Promise<Connected> {
  const wallets = getWallets()
    .get()
    .filter(
      (wallet) =>
        wallet.chains.some((chain) => chain.startsWith(SOLANA_CHAIN_PREFIX)) &&
        StandardConnect in wallet.features,
    );
  const [wallet] = wallets;
  if (!wallet) {
    return { error: 'No Solana wallet found in this browser. Paste an address instead.' };
  }
  try {
    const connect = (
      wallet.features[StandardConnect] as StandardConnectFeature[typeof StandardConnect]
    ).connect;
    const { accounts } = await connect();
    const account = accounts.find((item) =>
      item.chains.some((chain) => chain.startsWith(SOLANA_CHAIN_PREFIX)),
    );
    const disconnect = (wallet.features as Partial<StandardDisconnectFeature>)[StandardDisconnect];
    await disconnect?.disconnect().catch(() => undefined);
    return account
      ? { address: account.address }
      : { error: `${wallet.name} gave no Solana account. Paste an address instead.` };
  } catch {
    return { error: `${wallet.name} did not connect. Paste an address instead.` };
  }
}
