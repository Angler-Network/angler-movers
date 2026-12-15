import type { Config } from '../../config/config.ts';
import type { Evidence, Move } from '../../data-model.ts';
import type { Feedback } from './prompt.ts';

/**
 * A language model that writes a note draft. It returns the raw structured output; the caller
 * validates it with `noteDraftSchema` and runs the grounding check.
 */
export type NoteModel = {
  draft(move: Move, evidence: readonly Evidence[], feedback?: Feedback): Promise<unknown>;
};

/** Config with the settings a live call cannot work without. */
export type LlmSettings = Config['llm'] & { apiKey: string; model: string };

/** The provider stopped the reply at its output limit, so the draft is incomplete. */
export class LlmTruncatedError extends Error {
  override name = 'LlmTruncatedError';
  constructor() {
    super('The model reply was cut off at the output limit. Raise LLM_MAX_TOKENS.');
  }
}

export type ModelOptions = {
  fetch?: typeof fetch;
  /** The wait between two tries; a test gives one that does not wait. */
  sleep?: (ms: number) => Promise<void>;
};
