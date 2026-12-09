import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { type CallModelFile, callModelFileSchema } from './call-model-schema.ts';

export class CallModelError extends Error {
  override name = 'CallModelError';
}

/** Reads and validates the model file. A file that is missing or malformed stops the agent: a guess at a model would be a claim with no source. */
export function loadCallModel(path: string): CallModelFile {
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    throw new CallModelError(`GRADE_MODEL_FILE: cannot read ${path}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new CallModelError(`GRADE_MODEL_FILE: ${path} is not JSON`);
  }
  const parsed = callModelFileSchema.safeParse(json);
  if (!parsed.success) {
    throw new CallModelError(
      `GRADE_MODEL_FILE: ${path} is not a valid model: ${z.prettifyError(parsed.error)}`,
    );
  }
  return parsed.data;
}
