import { z } from 'zod';
import { flag } from '../../config/env-schema.ts';

/** Env variables of the language model that writes the notes. */
export const llmEnvShape = {
  LLM_PROVIDER: z.enum(['openai', 'anthropic']).default('openai'),
  LLM_BASE_URL: z.url().optional(),
  LLM_API_KEY: z.string().optional(),
  LLM_MODEL: z.string().optional(),
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
  LLM_MAX_TOKENS: z.coerce.number().int().positive().default(1024),
  // OpenAI-compatible servers only: stream the reply, so a slow reply is not cut by the wait for its
  // first byte and a proxy does not drop an idle connection. LLM_TIMEOUT_MS is then the longest gap
  // between two parts. Off by default: turn it on for a server whose long replies fail to connect.
  LLM_STREAM: flag.default(false),
  // A call that could not reach the model (no answer, a dropped connection) is made again this many
  // times, after LLM_RETRY_BACKOFF_MS, then twice that.
  LLM_CONNECT_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
  LLM_RETRY_BACKOFF_MS: z.coerce.number().int().min(0).max(60_000).default(2_000),
  // Model calls that run at once in one process (the watcher, the Who knew watcher, the CLI or the
  // web view). More wait for a free place; they do not fail.
  LLM_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(3).default(2),
};

type LlmEnv = z.infer<z.ZodObject<typeof llmEnvShape>>;

export function buildLlmConfig(env: LlmEnv) {
  return {
    provider: env.LLM_PROVIDER,
    baseUrl: env.LLM_BASE_URL,
    apiKey: env.LLM_API_KEY,
    model: env.LLM_MODEL,
    timeoutMs: env.LLM_TIMEOUT_MS,
    maxTokens: env.LLM_MAX_TOKENS,
    stream: env.LLM_STREAM,
    connectRetries: env.LLM_CONNECT_RETRIES,
    retryBackoffMs: env.LLM_RETRY_BACKOFF_MS,
    maxConcurrency: env.LLM_MAX_CONCURRENCY,
  } as const;
}
