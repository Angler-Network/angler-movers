import { describe, expect, it } from 'vitest';
import { type AlertSubject, matchAlert, parseTokenInput, type Watchlist } from './match.ts';

const MINT = 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm';
const OTHER_MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const WALLET = '5dnAFfATicBQr2Z3Mi9u4ZTfnU2TF12VH3C5YuWeKKqR';
const OTHER_WALLET = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM';

const list = (over: Partial<Watchlist> = {}): Watchlist => ({
  tokens: ['WIF'],
  wallets: [WALLET],
  minPct: 5,
  ...over,
});
const move = (over: Partial<Extract<AlertSubject, { kind: 'move' }>> = {}): AlertSubject => ({
  kind: 'move',
  mint: MINT,
  symbol: 'WIF',
  changePct: 8,
  ...over,
});
const whoknew = (buyers: string[], over: Partial<AlertSubject> = {}): AlertSubject =>
  ({ kind: 'whoknew', mint: MINT, symbol: 'WIF', buyers, ...over }) as AlertSubject;

describe('matchAlert for a move note', () => {
  it('matches a watched token over the minimum, up or down', () => {
    expect(matchAlert(list(), move({ changePct: 8 }))).toHaveLength(2);
    expect(matchAlert(list(), move({ changePct: -8 }))).toHaveLength(2);
    expect(matchAlert(list(), move({ changePct: 5 }))).toBeDefined();
  });

  it('does not match under the minimum or for a token that is not watched', () => {
    expect(matchAlert(list(), move({ changePct: 4.9 }))).toBeUndefined();
    expect(matchAlert(list(), move({ changePct: -4.9 }))).toBeUndefined();
    expect(matchAlert(list(), move({ symbol: 'BONK', mint: OTHER_MINT }))).toBeUndefined();
  });

  it('does not send a move because a followed wallet exists', () => {
    expect(matchAlert(list({ tokens: [] }), move())).toBeUndefined();
  });
});

describe('matchAlert for a Who knew note', () => {
  it('matches a followed wallet among the buyers, with the wallet as the reason', () => {
    expect(matchAlert(list({ tokens: [] }), whoknew([OTHER_WALLET, WALLET]))).toEqual([
      { kind: 'wallet', wallet: WALLET },
    ]);
  });

  it('matches a watched token with no wallet, and ignores the minimum', () => {
    expect(matchAlert(list({ wallets: [], minPct: 50 }), whoknew([OTHER_WALLET]))).toEqual([
      { kind: 'token', symbol: 'WIF' },
    ]);
  });

  it('says both reasons when both hold', () => {
    expect(matchAlert(list(), whoknew([WALLET]))).toHaveLength(2);
  });

  it('does not match when neither the token nor a wallet is on the list', () => {
    expect(matchAlert(list({ tokens: ['BONK'] }), whoknew([OTHER_WALLET]))).toBeUndefined();
  });
});

describe('token match', () => {
  it('reads a symbol without case and a mint exactly', () => {
    expect(matchAlert(list({ tokens: ['wif'] }), move())).toBeDefined();
    expect(matchAlert(list({ tokens: [MINT] }), move({ symbol: 'OTHER' }))).toBeDefined();
    expect(
      matchAlert(list({ tokens: [MINT.toLowerCase()] }), move({ symbol: 'OTHER' })),
    ).toBeUndefined();
  });
});

describe('parseTokenInput', () => {
  it('keeps a mint and a symbol, drops a leading $, and refuses the rest', () => {
    expect(parseTokenInput(MINT)).toBe(MINT);
    expect(parseTokenInput('$WIF')).toBe('WIF');
    expect(parseTokenInput('two words')).toBeUndefined();
    expect(parseTokenInput('')).toBeUndefined();
  });
});
