import { describe, expect, it } from 'vitest';
import { type KnownToken, matchQuery } from './tokens.ts';

const MINT = 'So11111111111111111111111111111111111111112';
const known: KnownToken[] = [
  { mint: 'AAA1111111111111111111111111111111111111111', symbol: 'JUP' },
  { mint: 'BBB1111111111111111111111111111111111111111', symbol: 'ABC' },
  { mint: 'CCC1111111111111111111111111111111111111111', symbol: 'abc' },
];

describe('what the token field names', () => {
  it.each([
    ['a mint opens its page, known or not', MINT, { kind: 'mint', mint: MINT }],
    ['a symbol of one token, in any case', 'jup', { kind: 'tokens', tokens: [known[0]] }],
    [
      'two tokens that share a symbol are both listed, never one picked',
      'Abc',
      { kind: 'tokens', tokens: [known[1], known[2]] },
    ],
    ['a symbol the agent holds no note about', 'zzz', { kind: 'tokens', tokens: [] }],
    ['a name is not a symbol', 'Jupiter', { kind: 'tokens', tokens: [] }],
  ])('%s', (_, query, match) => {
    expect(matchQuery(known, query)).toEqual(match);
  });
});
