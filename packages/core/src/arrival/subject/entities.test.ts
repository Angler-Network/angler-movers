import { describe, expect, it } from 'vitest';
import type { NewsEntity } from '../../sources/angler/index.ts';
import { entitySkip, soleSubject } from './entities.ts';

const entity = (
  type: string,
  name: string,
  symbol: string | null,
  role: string | null,
): NewsEntity => ({ type, name, symbol, role });

const META_COIN = entity('coin', 'MetaDAO', 'META', 'primary');

// #170: the news names the symbol, but its subject can be another asset with the same symbol.
const rows: [string, NewsEntity[] | undefined, string | undefined][] = [
  ['the coin is the primary subject', [META_COIN], undefined],
  [
    'a primary equity shares the symbol (the META headline)',
    [entity('equity', 'Meta Platforms', 'META', 'primary'), META_COIN],
    'META is Meta Platforms here',
  ],
  [
    'a primary company shares the name, with no symbol',
    [entity('company', 'MetaDAO', null, 'primary'), META_COIN],
    'META is MetaDAO here',
  ],
  [
    'another coin with the symbol is primary too',
    [META_COIN, entity('coin', 'Metadium', 'META', 'primary')],
    'META is Metadium here',
  ],
  [
    'the coin is only mentioned',
    [entity('coin', 'MetaDAO', 'META', 'mentioned')],
    'MetaDAO is only mentioned in the news, Angler does not name it a primary subject',
  ],
  [
    'an equity of the same symbol is only mentioned',
    [entity('equity', 'Meta Platforms', 'META', 'mentioned'), META_COIN],
    undefined,
  ],
  [
    'another coin of another name and symbol is primary too',
    [META_COIN, entity('coin', 'Jupiter', 'JUP', 'primary')],
    undefined,
  ],
  ['Angler gave no entities', undefined, undefined],
  [
    'the entities have no role (fixture recorded before roles)',
    [entity('coin', 'MetaDAO', 'META', null)],
    undefined,
  ],
  [
    'no entity is the coin: the text rule decides',
    [entity('equity', 'Meta Platforms', 'META', 'primary')],
    undefined,
  ],
];

describe('entity rule of the subject (#170)', () => {
  it.each(rows)('%s', (_name, entities, skip) => {
    expect(entitySkip({ entities, title: 'A model launches' }, 'META', 'MetaDAO')?.reason).toBe(
      skip,
    );
  });

  // #170 follow-up: two primary coins, the one the title names first is the subject.
  const jup = entity('coin', 'Jupiter', 'JUP', 'primary');
  const manifest = entity('coin', 'Manifesting', 'MANIFEST', 'primary');
  const sol = entity('coin', 'Solana', 'SOL', 'mentioned');
  const later = 'JUP is not the first primary coin the title names: Manifesting comes first';
  const order: [string, string, string, string | undefined][] = [
    [
      'the title names the other primary coin first (the old demo headline)',
      'Manifest says Jupiter stopped routing orders to it',
      'JUP',
      later,
    ],
    [
      'the title names the coin first',
      'Jupiter says Manifest stopped listing it',
      'JUP',
      undefined,
    ],
    ['the title names only the other primary coin', 'Manifest shuts its venue down', 'JUP', later],
    ['the title names only the coin', 'Jupiter adds a vault', 'JUP', undefined],
    ['the title names neither', 'A venue shuts down', 'JUP', undefined],
    [
      'the coin is the one the title names first',
      'Manifest says Jupiter stopped',
      'MANIFEST',
      undefined,
    ],
  ];
  it.each(order)('with two primary coins, %s', (_name, title, symbol, skip) => {
    const name = symbol === 'JUP' ? 'Jupiter' : 'Manifesting';
    const found = entitySkip({ entities: [sol, manifest, jup], title }, symbol, name);
    expect(found?.reason).toBe(skip);
  });

  it('knows the coin is the one primary subject only when no other entity is primary', () => {
    const jup = entity('coin', 'Jupiter', 'JUP', 'primary');
    const manifest = entity('coin', 'Manifesting', 'MANIFEST', 'primary');
    expect(
      soleSubject(
        { entities: [jup, entity('coin', 'Solana', 'SOL', 'mentioned')] },
        'JUP',
        'Jupiter',
      ),
    ).toBe(true);
    expect(soleSubject({ entities: [jup, manifest] }, 'JUP', 'Jupiter')).toBe(false);
    expect(soleSubject({}, 'JUP', 'Jupiter')).toBe(false);
  });
});
