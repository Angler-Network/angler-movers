import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../../config/config.ts';
import { resultsSchema } from '../schema/results-schema.ts';
import { CallModelError, loadCallModel, loadResults } from './call-model.ts';

describe('the model and results files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'call-model-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('are the committed ones by default', () => {
    const { grade } = loadConfig({});
    expect(grade.model.size.model.features.length).toBeGreaterThan(0);
    expect(grade.results.test.rows).toBeGreaterThan(0);
  });

  it('keep no train-split rate: the results schema keeps where the fitted moves start and drops the rest', () => {
    const { grade } = loadConfig({});
    const withTrain = {
      ...grade.results,
      train: { ...grade.results.train, rows: 1722, rate: 0.9 },
      withToday: { rate: 0.9 },
    };
    const parsed = resultsSchema.parse(withTrain);
    expect(Object.keys(parsed.train)).toEqual(['from']);
    expect(parsed).not.toHaveProperty('withToday');
  });

  it('are read when a note or the page needs them, so training runs with the file missing', () => {
    const config = loadConfig({ GRADE_MODEL_FILE: join(dir, 'absent.json') });
    expect(config.backtest.trainShare).toBeGreaterThan(0);
    expect(() => config.grade.model).toThrow(ConfigError);
  });

  it.each([
    ['GRADE_MODEL_FILE', loadCallModel],
    ['GRADE_RESULTS_FILE', loadResults],
  ] as const)('stop the agent when %s is missing, not JSON or not a model', (variable, load) => {
    const text = join(dir, 'text.json');
    const other = join(dir, 'other.json');
    writeFileSync(text, 'not json');
    writeFileSync(other, '{"status":"guess"}');
    for (const path of [join(dir, 'absent.json'), text, other]) {
      expect(() => load(path)).toThrow(CallModelError);
      const config = loadConfig({ [variable]: path });
      expect(() => config.grade.model).toThrow(new RegExp(variable));
    }
  });

  it.each([
    ['BACKTEST_SIZE_FLAT_PCT', '1'],
    ['BACKTEST_SIZE_LARGE_PCT', '20'],
    ['BACKTEST_CRASH_PCT', '10'],
  ])('refuses to score when %s is not the edge the models were trained with', (name, value) => {
    const { grade } = loadConfig({ [name]: value });
    expect(() => grade.model).toThrow(new RegExp(`${name} is ${value}, but the models`));
  });

  it('refuses a candle size the features were not trained on', () => {
    expect(() => loadConfig({ GRADE_CANDLE_MINUTES: '15' }).grade.model).toThrow(
      /GRADE_CANDLE_MINUTES must be 5/,
    );
  });
});
