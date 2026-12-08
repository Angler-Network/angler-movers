import type { Config } from '../config.ts';
import type { Evidence, Move } from '../model.ts';
import { createAnthropicModel } from './anthropic.ts';
import { createOpenAiModel } from './openai.ts';
import type { Feedback } from './prompt.ts';

/**
 * A language model that writes a note draft. It returns the raw structured output; the caller
 * validates it with `noteDraftSchema` and runs the grounding check.
 */
export type NoteModel = {
  draft(move: Move, evidence: readonly Evidence[], feedback?: Feedback): Promise<unknown>;
};

export class LlmConfigError extends Error {
  override name = 'LlmConfigError';
}

/** Config with the settings a live call cannot work without. */
export type LlmSettings = Config['llm'] & { apiKey: string; model: string };

/** The provider stopped the reply at its output limit, so the draft is incomplete. */
export class LlmTruncatedError extends Error {
  override name = 'LlmTruncatedError';
  constructor() {
    super('The model reply was cut off at the output limit. Raise LLM_MAX_TOKENS.');
  }
}

export type ModelOptions = { fetch?: typeof fetch };

export function createNoteModel(llm: Config['llm'], options: ModelOptions = {}): NoteModel {
  if (!llm.apiKey || !llm.model) {
    throw new LlmConfigError('Writing notes needs LLM_API_KEY and LLM_MODEL.');
  }
  const settings = { ...llm, apiKey: llm.apiKey, model: llm.model };
  return llm.provider === 'anthropic'
    ? createAnthropicModel(settings, options)
    : createOpenAiModel(settings, options);
}
