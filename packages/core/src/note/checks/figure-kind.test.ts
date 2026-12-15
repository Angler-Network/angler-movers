import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.ts';
import type { Evidence, NoteDraft } from '../../data-model.ts';
import { llmFixturesDir, loadNoteFixtures } from '../fixtures.ts';
import { checkFigureKinds } from './figure-kind.ts';

const SOURCE = {
  provider: 'coingecko',
  url: 'https://www.geckoterminal.com/solana/pools/pool',
  endpoint: '/x',
  fetchedAt: '2026-12-08T11:06:52.000Z',
} as const;

const item = (id: string, kind: Evidence['kind'], unit: Evidence['unit']): Evidence => ({
  id,
  kind,
  label: kind,
  value: 1,
  unit,
  source: SOURCE,
});

/** One item of each kind that a note about a token holds. */
const EVIDENCE: Evidence[] = [
  item('e1', 'price', 'usd'),
  item('e2', 'volume', 'usd'),
  item('e3', 'market_cap', 'usd'),
  item('e4', 'price_change', 'pct'),
  item('e5', 'liquidity', 'usd'),
  item('e6', 'ohlcv', 'usd'),
  item('e7', 'ohlcv', 'usd'),
  item('e8', 'trades', 'count'),
  item('e9', 'trades', 'count'),
  item('e10', 'holders', 'count'),
  item('e11', 'holders', 'pct'),
  item('e12', 'supply', 'tokens'),
];

const draftOf = (text: string): NoteDraft => ({
  headline: 'The token moved {e4}',
  sentences: [{ text, evidence: ['e1'] }],
});

const problemsOf = (text: string) =>
  checkFigureKinds(draftOf(text), EVIDENCE).map((issue) => issue.problem);

describe('checkFigureKinds', () => {
  it.each([
    [
      'a price called a volume (the recorded ANSEM draft)',
      'Trading volume over the last day was {e1} in price terms against {e2} in volume, and the market cap stands at {e3}.',
      'e1',
    ],
    ['a volume called a price', 'The price is {e2} over the last day.', 'e2'],
    ['a percent called a market cap', 'The market cap is {e4} of the window.', 'e4'],
    ['a count called liquidity', 'The top pool holds liquidity of {e8} today.', 'e8'],
    ['a market cap called liquidity', 'Top pool liquidity is {e3}.', 'e3'],
    [
      'a price after words about liquidity',
      'The top pool holds liquidity of {e5} against volume of {e1}.',
      'e1',
    ],
    ['a price after words about volume', 'The market cap is {e3} and the volume of {e1}.', 'e1'],
    ['a liquidity figure after words about price', 'Volume of {e2} against price of {e5}.', 'e5'],
  ])('rejects %s', (_name, text, id) => {
    expect(problemsOf(text)).toEqual([expect.stringContaining(`{${id}}`)]);
  });

  it.each([
    'PQC fell {e4} over the window and now trades at {e1}.',
    'The price ranged from a high of {e6} to a low of {e7}, so most of the decline already happened within the window.',
    'The window range ran from a high of {e6} to a low of {e7}, so price sits near the bottom of that range.',
    'Daily volume is {e2} against a market cap of {e3}, and the top pool holds {e5} in liquidity, so the market is thin.',
    'The top pool holds {e5} in liquidity against {e2} in daily volume, and market cap is {e3}.',
    'Daily trading volume is {e2} against a market cap of {e3}, with top pool liquidity of {e5}.',
    'Recent trades lean toward buying, with {e8} buys against {e9} sells, so the latest flow does not show heavy selling.',
    'Among the trades read, buys number {e8} and sells number {e9}.',
    'The largest holders control {e11} of supply across {e10} wallets, which is a concentration risk.',
    'Top pool liquidity is {e5}, and the largest holders control {e11} of supply, so concentration is a risk.',
    'The price rose {e4} over the window.',
    'The total supply is {e12}.',
    'The share of supply is {e11}.',
    'The token trades near its low at {e1}.',
    'PUMP sits near the window high at {e1}.',
    'After a drop it trades at {e1}.',
    'The decline took it to {e1}.',
    'The change over the window was {e1}.',
  ])('accepts a correct sentence: %s', (text) => {
    expect(problemsOf(text)).toEqual([]);
  });

  it('reports the headline too', () => {
    const issues = checkFigureKinds(
      { headline: 'Volume of {e1}', sentences: [{ text: 'It moved {e4}.', evidence: ['e4'] }] },
      EVIDENCE,
    );
    expect(issues.map((issue) => issue.where)).toEqual(['headline']);
  });

  it('accepts every recorded draft of the demo set', async () => {
    const recorded = await loadNoteFixtures(llmFixturesDir(loadConfig({ DEMO_MODE: 'true' })));
    const failures = recorded.flatMap(({ move, evidence, draft }) =>
      checkFigureKinds(draft, evidence).map((issue) => `${move.token.symbol} ${issue.where}`),
    );
    expect(failures).toEqual([]);
  });
});
