import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../config.ts';
import { CallModelError, loadCallModel } from './call-model.ts';
import { callModelFileSchema } from './call-model-schema.ts';

describe('the model file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'call-model-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('is the committed one by default', () => {
    expect(loadConfig({}).grade.model).toEqual({ status: 'none' });
  });

  it.each([
    ['missing', 'absent.json', null],
    ['not JSON', 'text.json', 'not json'],
    ['not a model', 'other.json', '{"status":"guess"}'],
  ])('stops the agent when it is %s, and names the variable', (_, name, content) => {
    const path = join(dir, name);
    if (content !== null) writeFileSync(path, content);
    expect(() => loadCallModel(path)).toThrow(CallModelError);
    expect(() => loadConfig({ GRADE_MODEL_FILE: path })).toThrow(ConfigError);
    expect(() => loadConfig({ GRADE_MODEL_FILE: path })).toThrow(/GRADE_MODEL_FILE/);
  });

  describe('a trained model', () => {
    const held = (
      counts: Record<string, number>,
      majorityClass: string,
      called: number,
      hits: number,
    ) => ({
      from: '2026-12-01T00:00:00.000Z',
      to: '2026-12-05T00:00:00.000Z',
      counts,
      majorityClass,
      called,
      hits,
    });
    const trained = {
      status: 'trained',
      id: 'm1',
      coefficients: { anything: 'the model files adds' },
      heldOut: {
        size: held({ flat: 10, small: 50, large: 40 }, 'small', 100, 60),
        risk: held({ no_crash: 90, crash: 10 }, 'no_crash', 100, 92),
        direction: held({ continued: 30, reversed: 50, flat: 20 }, 'reversed', 25, 20),
      },
    };

    it('is accepted, with the keys the page does not read', () => {
      expect(callModelFileSchema.safeParse(trained).success).toBe(true);
    });

    it.each([
      ['more hits than calls', { risk: { ...trained.heldOut.risk, hits: 101 } }],
      ['more calls than moves', { size: { ...trained.heldOut.size, called: 101 } }],
      ['a class the call does not have', { size: held({ big: 100 }, 'big', 100, 50) }],
      [
        'a majority class the call does not have',
        { risk: { ...trained.heldOut.risk, majorityClass: 'flat' } },
      ],
    ])('is refused with %s', (_, change) => {
      const file = { ...trained, heldOut: { ...trained.heldOut, ...change } };
      expect(callModelFileSchema.safeParse(file).success).toBe(false);
    });
  });
});
