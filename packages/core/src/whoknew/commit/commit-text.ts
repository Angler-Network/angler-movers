import type { Config } from '../../config/config.ts';
import { formatTime } from '../../note/render/format.ts';
import { explorerPageUrl, type Rpc, readMemo } from '../../sources/solana/index.ts';
import type { WhoKnewNote } from '../note-schema.ts';
import { MEMO_PREFIX, memoText, noteHash } from './commit.ts';

type Commit = NonNullable<WhoKnewNote['commit']>;

export interface CommitView {
  /** What the note says of its record on chain, in one sentence. */
  text: string;
  /** The explorer page of the memo transaction; absent where nothing was sent. */
  url?: string;
  /** How a reader checks the hash again. */
  howTo: string;
}

/** The page of the memo transaction on the cluster the commit was sent to. */
function commitUrl(commit: Commit, explorer: Config['solana']): string | undefined {
  if ((commit.status !== 'sent' && commit.status !== 'unconfirmed') || !commit.signature)
    return undefined;
  const page = explorerPageUrl(explorer.explorerUrl, explorer.explorerTxPath, commit.signature);
  return commit.cluster ? `${page}?cluster=${commit.cluster}` : page;
}

/** What a view says of the record of a note on chain; undefined for a note stored with no key set. */
export function commitView(
  note: Pick<WhoKnewNote, 'id' | 'commit'>,
  explorer: Config['solana'],
): CommitView | undefined {
  const { commit } = note;
  if (!commit) return undefined;
  const howTo = `The memo holds "${memoText('<hash>')}" with the SHA-256 of what the note says before the price after: the news, the pools, their windows and the buyers with their amounts and transactions. Run \`movers whoknew verify ${note.id}\`: it reads the memo from the chain, computes the hash again from the stored note, and the two must be equal.`;
  if (commit.status === 'sent') {
    const url = commitUrl(commit, explorer);
    return {
      text: `Committed at ${formatTime(commit.at)}${commit.beforeOutcome ? ', before the price result' : ', after the price result was read'}.`,
      ...(url && { url }),
      howTo,
    };
  }
  if (commit.status === 'unconfirmed') {
    const url = commitUrl(commit, explorer);
    return {
      text: `A memo was sent at ${formatTime(commit.at)} but the cluster had not confirmed it when the wait ended: the record on chain is not proven.`,
      ...(url && { url }),
      howTo,
    };
  }
  return {
    text:
      commit.status === 'skipped'
        ? 'No record on chain: the limit of memos for the hour was reached.'
        : 'No record on chain: the memo could not be sent.',
    howTo,
  };
}

/** What `verifyCommit` found. Only `checked` has compared a hash with the chain. */
export type Verification =
  | { kind: 'no-commit' }
  /** The note was stored with no memo: a failed send or the hourly limit. There is nothing to verify. */
  | { kind: 'no-record'; status: 'failed' | 'skipped' }
  /** The node does not hold the transaction (not confirmed yet, another cluster, or a failed one). */
  | { kind: 'not-found'; signature: string }
  | {
      kind: 'checked';
      signature: string;
      /** The hash the note stored when it was committed. */
      stored: string;
      /** The hash of the note as it is now. */
      recomputed: string;
      /** The hash in the memo on chain; absent when the memo is not one of this agent's. */
      onChain: string | undefined;
      blockTime: string | undefined;
      match: boolean;
    };

/**
 * The hash of the note as it is now against the hash in the memo that the chain holds for its
 * signature. A note with no memo to read (failed, skipped) is refused, not called a match.
 */
export async function verifyCommit(note: WhoKnewNote, rpc: Rpc): Promise<Verification> {
  const { commit } = note;
  if (!commit) return { kind: 'no-commit' };
  if (commit.status === 'failed' || commit.status === 'skipped' || !commit.signature) {
    return { kind: 'no-record', status: commit.status === 'skipped' ? 'skipped' : 'failed' };
  }
  const memo = await readMemo(rpc, commit.signature);
  if (!memo) return { kind: 'not-found', signature: commit.signature };
  const recomputed = noteHash(note);
  const onChain = memo.text.startsWith(MEMO_PREFIX)
    ? memo.text.slice(MEMO_PREFIX.length)
    : undefined;
  return {
    kind: 'checked',
    signature: commit.signature,
    stored: commit.hash,
    recomputed,
    onChain,
    blockTime: memo.blockTime,
    match: onChain === recomputed && commit.hash === recomputed,
  };
}
