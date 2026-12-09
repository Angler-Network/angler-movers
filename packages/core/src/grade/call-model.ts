import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { type ModelFile, modelFileSchema } from '../backtest/model/file.ts';
import { type Results, resultsSchema } from './results-schema.ts';

export class CallModelError extends Error {
  override name = 'CallModelError';
}

/** Reads and validates a JSON file. One that is missing or malformed stops the agent: a guess at a model would be a claim with no source. */
function readJson<T>(variable: string, path: string, schema: z.ZodType<T>): T {
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    throw new CallModelError(`${variable}: cannot read ${path}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new CallModelError(`${variable}: ${path} is not JSON`);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new CallModelError(`${variable}: ${path} is not valid: ${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}

export const loadCallModel = (path: string): ModelFile =>
  readJson('GRADE_MODEL_FILE', path, modelFileSchema);

export const loadResults = (path: string): Results =>
  readJson('GRADE_RESULTS_FILE', path, resultsSchema);
