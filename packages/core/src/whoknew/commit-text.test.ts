import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import { noteHash } from './commit.ts';
import { commitView, verifyCommit } from './commit-text.ts';
import type { WhoKnewNote } from './model.ts';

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
    expect(view?.text).toBe('Committed at 10:10 UTC, 8 Dec 2026, before the price result.');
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

  it('matches the stored hash with the hash of the note now, and sees a change', () => {
    const hash = noteHash(note);
    expect(verifyCommit({ ...note, commit: { ...commit({ hash }).commit } })).toMatchObject({
      match: true,
    });
    const changed = { ...note, news: { ...note.news, id: 2 }, commit: commit({ hash }).commit };
    expect(verifyCommit(changed)).toMatchObject({ match: false, stored: hash });
    expect(verifyCommit(note)).toBeUndefined();
  });
});
