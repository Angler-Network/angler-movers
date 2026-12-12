import type { Config } from '../config.ts';
import { formatTime } from '../note/format.ts';
import { explorerPageUrl } from '../sources/solana/index.ts';
import { memoText, noteHash } from './commit.ts';
import type { WhoKnewNote } from './model.ts';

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
  if (commit.status !== 'sent' || !commit.signature) return undefined;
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
  const howTo = `The memo holds "${memoText('<hash>')}" with the SHA-256 of what the note says before the price after: the news, the pools, their windows and the buyers with their amounts and transactions. Run \`movers whoknew verify ${note.id}\` to compute it again from the stored note; the two hashes must be equal.`;
  if (commit.status === 'sent') {
    const url = commitUrl(commit, explorer);
    return {
      text: `Committed at ${formatTime(commit.at)}${commit.beforeOutcome ? ', before the price result' : ', after the price result was read'}.`,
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

export interface Verification {
  stored: string;
  recomputed: string;
  match: boolean;
}

/** The stored hash against the hash of the note as it is now; undefined for a note with no commit. */
export function verifyCommit(note: WhoKnewNote): Verification | undefined {
  if (!note.commit) return undefined;
  const recomputed = noteHash(note);
  return { stored: note.commit.hash, recomputed, match: recomputed === note.commit.hash };
}
