import { APIConnectionError as AnthropicConnectionError } from '@anthropic-ai/sdk';
import { APIConnectionError as OpenAiConnectionError } from 'openai';
import type { Config } from '../config.ts';
import { HttpError, showsFailure, UnreachableError } from '../http.ts';
import type { Evidence, Move } from '../model.ts';
import { reportService } from '../status/observe.ts';
import { createAnthropicModel } from './anthropic.ts';
import { providerDetail } from './llm-error.ts';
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

/** Both SDKs throw an error with the HTTP status, or a connection error with none: say which service failed. */
function namingTheService(model: NoteModel, secrets: readonly (string | undefined)[]): NoteModel {
  return {
    async draft(...args) {
      try {
        const draft = await model.draft(...args);
        reportService('llm', true);
        return draft;
      } catch (error) {
        const status = (error as { status?: unknown } | null)?.status;
        if (typeof status === 'number') {
          const failure = new HttpError(status, 'the model', 'llm', providerDetail(error, secrets));
          reportService('llm', !showsFailure(failure.status));
          throw failure;
        }
        if (error instanceof OpenAiConnectionError || error instanceof AnthropicConnectionError) {
          reportService('llm', false);
          throw new UnreachableError('llm');
        }
        throw error;
      }
    },
  };
}

export function createNoteModel(llm: Config['llm'], options: ModelOptions = {}): NoteModel {
  if (!llm.apiKey || !llm.model) {
    throw new LlmConfigError('Writing notes needs LLM_API_KEY and LLM_MODEL.');
  }
  const settings = { ...llm, apiKey: llm.apiKey, model: llm.model };
  return namingTheService(
    llm.provider === 'anthropic'
      ? createAnthropicModel(settings, options)
      : createOpenAiModel(settings, options),
    [settings.apiKey, settings.baseUrl],
  );
}
