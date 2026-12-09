import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../config.ts';
import { CallModelError, loadCallModel, loadResults } from './call-model.ts';

describe('the model and results files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'call-model-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('are the committed ones by default, and hold no train-split rate to show', () => {
    const { grade } = loadConfig({});
    expect(grade.model.size.model.features.length).toBeGreaterThan(0);
    expect(grade.results.test.rows).toBeGreaterThan(0);
    expect(JSON.stringify(grade.results.asOf)).not.toMatch(/"train/);
  });

  it.each([
    ['GRADE_MODEL_FILE', loadCallModel],
    ['GRADE_RESULTS_FILE', loadResults],
  ] as const)('stop the agent when %s is missing, not JSON or not a model', (variable, load) => {
    const missing = join(dir, 'absent.json');
    const text = join(dir, 'text.json');
    const other = join(dir, 'other.json');
    writeFileSync(text, 'not json');
    writeFileSync(other, '{"status":"guess"}');
    for (const path of [missing, text, other]) {
      expect(() => load(path)).toThrow(CallModelError);
      expect(() => loadConfig({ [variable]: path })).toThrow(ConfigError);
      expect(() => loadConfig({ [variable]: path })).toThrow(new RegExp(variable));
    }
  });
});
