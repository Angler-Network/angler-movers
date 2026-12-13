import type { Config } from '../config.ts';
import { failureKind, HttpError, showsFailure, UnreachableError } from '../http.ts';
import type { Evidence, Move } from '../model.ts';
import { reportService } from '../status/observe.ts';
import { createAnthropicModel } from './anthropic.ts';
import { processCallLimit } from './call-limit.ts';
import { connectionCause, isConnectionFailure, isTimeout } from './connection.ts';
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

export type ModelOptions = {
  fetch?: typeof fetch;
  /** The wait between two tries; a test gives one that does not wait. */
  sleep?: (ms: number) => Promise<void>;
};

/**
 * Both SDKs throw an error with the HTTP status, or a connection error with none: say which service
 * failed. A connection error (no answer, a dropped connection, a stream gone idle) is tried again
 * `connectRetries` times with a growing wait, and the error that ends the call names its cause and
 * how long it ran. Every call waits for a place under the process limit first.
 */
function namingTheService(
  model: NoteModel,
  secrets: readonly (string | undefined)[],
  {
    connectRetries,
    retryBackoffMs,
    maxConcurrency,
  }: Pick<Config['llm'], 'connectRetries' | 'retryBackoffMs' | 'maxConcurrency'>,
  sleep: (ms: number) => Promise<void>,
): NoteModel {
  const limit = processCallLimit(maxConcurrency);
  return {
    async draft(...args) {
      for (let attempt = 0; ; attempt++) {
        const startedAt = Date.now();
        try {
          const draft = await limit.run(() => model.draft(...args));
          reportService('llm', true);
          return draft;
        } catch (error) {
          const status = (error as { status?: unknown } | null)?.status;
          if (typeof status === 'number') {
            const failure = new HttpError(
              status,
              'the model',
              'llm',
              providerDetail(error, secrets),
            );
            reportService('llm', !showsFailure(failure.status), failureKind(failure));
            throw failure;
          }
          if (!isConnectionFailure(error)) throw error;
          if (attempt < connectRetries) {
            await sleep(retryBackoffMs * 2 ** attempt);
            continue;
          }
          const detail = connectionCause(error, secrets);
          const unreachable = new UnreachableError('llm', isTimeout(error), {
            ...(detail && { detail }),
            elapsedMs: Date.now() - startedAt,
          });
          reportService('llm', false, failureKind(unreachable));
          throw unreachable;
        }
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
    llm,
    options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms))),
  );
}
