import { describe, expect, it, vi } from 'vitest';

vi.mock('../core.ts', () => ({ rankNotes: vi.fn(), rankRules: vi.fn(), strongest: vi.fn() }));

const { viewHref, viewOf } = await import('./who-knew-view.ts');

describe('the order and the filter of the Who knew list', () => {
  it.each([
    ['no query', {}, { order: 'newest', show: 'all' }, '/who-knew'],
    [
      'both set',
      { order: 'strongest', show: 'unusual' },
      { order: 'strongest', show: 'unusual' },
      '/who-knew?order=strongest&show=unusual',
    ],
    [
      'values that are not options',
      { order: 'oldest', show: ['move', 'all'] },
      { order: 'newest', show: 'move' },
      '/who-knew?show=move',
    ],
  ])('%s', (_name, params, view, href) => {
    expect(viewOf(params)).toEqual(view);
    expect(viewHref(viewOf(params))).toBe(href);
  });

  it('keeps the view in the link to the next page', () => {
    expect(viewHref({ order: 'strongest', show: 'all' }, 3)).toBe(
      '/who-knew?order=strongest&page=3',
    );
  });
});
