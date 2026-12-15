import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.ts';
import type { Rpc } from '../../sources/solana/index.ts';
import type { WhoKnewNote } from '../note-schema.ts';
import { memoText, noteHash } from './commit.ts';
import { commitView, verifyCommit } from './commit-text.ts';

const { solana } = loadConfig({ DEMO_MODE: 'true' });
const HASH = 'a'.repeat(64);
const commit = (over: Partial<NonNullable<WhoKnewNote['commit']>>) => ({
  id: '1-M',
  commit: {
    hash: HASH,
    at: '2026-12-08T10:10:00.000Z',
    status: 'sent' as const,
    signature: 'SIG',
    beforeOutcome: true,
    ...over,
  },
});

describe('what a note says of its record on chain', () => {
  it('names the time and links the memo, before the price result', () => {
    const view = commitView(commit({}), solana);
    expect(view?.text).toBe('Committed at 8 Dec 2026, 10:10 UTC, before the price result.');
    expect(view?.url).toBe(`${solana.explorerUrl.replace(/\/$/, '')}/tx/SIG`);
    expect(view?.howTo).toContain('movers whoknew verify 1-M');
  });

  it('puts the cluster in the link and says when the price result was known already', () => {
    const view = commitView(commit({ cluster: 'devnet', beforeOutcome: false }), solana);
    expect(view?.url).toMatch(/\/tx\/SIG\?cluster=devnet$/);
    expect(view?.text).toContain('after the price result was read');
  });

  it.each([
    ['failed', 'the memo could not be sent'],
    ['skipped', 'the limit of memos for the hour was reached'],
  ] as const)(
    'says there is no record on chain for a %s send, and shows no link',
    (status, why) => {
      const view = commitView(commit({ status, signature: undefined }), solana);
      expect(view?.text).toBe(`No record on chain: ${why}.`);
      expect(view?.url).toBeUndefined();
    },
  );

  it('does not call an unconfirmed memo a record, and still links it', () => {
    const view = commitView(commit({ status: 'unconfirmed' }), solana);
    expect(view?.text).toContain('not confirmed');
    expect(view?.text).toContain('not proven');
    expect(view?.url).toContain('/tx/SIG');
  });

  it('says nothing for a note stored with no key', () => {
    expect(commitView({ id: '1-M' }, solana)).toBeUndefined();
  });
});

describe('verifying a note', () => {
  const note = {
    news: { id: 1, url: 'https://news.test/1', publishedAt: '2026-12-08T10:00:00.000Z' },
    token: { mint: 'M' },
    summary: [],
    evidence: [],
  } as unknown as WhoKnewNote;
  const MEMO = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
  /** The chain, as getTransaction answers for a transaction that holds this memo text. */
  const chain = (text: string | null) =>
    (async () =>
      text === null
        ? null
        : {
            meta: { err: null },
            blockTime: 1_796_700_000,
            transaction: { message: { instructions: [{ programId: MEMO, parsed: text }] } },
          }) as unknown as Rpc;
  const hash = noteHash(note);
  const committed = (over = {}) => ({ ...note, commit: commit({ hash, ...over }).commit });

  it('reads the memo from the chain and matches it with the note as it is now', async () => {
    expect(await verifyCommit(committed(), chain(memoText(hash)))).toMatchObject({
      kind: 'checked',
      match: true,
      onChain: hash,
      blockTime: '2026-12-08T03:20:00.000Z',
    });
  });

  it.each([
    ['a memo with another hash', memoText('b'.repeat(64))],
    ['a memo that is not of this agent', 'hello'],
  ])('sees %s', async (_name, text) => {
    expect(await verifyCommit(committed(), chain(text))).toMatchObject({
      kind: 'checked',
      match: false,
    });
  });

  it('sees a note that changed since it was committed, though the chain still holds the old hash', async () => {
    const changed = { ...committed(), news: { ...note.news, id: 2 } };
    expect(await verifyCommit(changed, chain(memoText(hash)))).toMatchObject({
      match: false,
      stored: hash,
      onChain: hash,
    });
  });

  it('says so when the node does not hold the transaction, and refuses notes with no memo', async () => {
    expect(await verifyCommit(committed(), chain(null))).toEqual({
      kind: 'not-found',
      signature: 'SIG',
    });
    expect(
      await verifyCommit(
        committed({ status: 'failed', signature: undefined }),
        chain(memoText(hash)),
      ),
    ).toEqual({ kind: 'no-record', status: 'failed' });
    expect(
      await verifyCommit(
        committed({ status: 'skipped', signature: undefined }),
        chain(memoText(hash)),
      ),
    ).toEqual({ kind: 'no-record', status: 'skipped' });
    expect(await verifyCommit(note, chain(memoText(hash)))).toEqual({ kind: 'no-commit' });
  });
});
