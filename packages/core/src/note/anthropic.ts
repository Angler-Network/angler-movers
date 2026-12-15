import Anthropic from '@anthropic-ai/sdk';
import { noteDraftJsonSchema } from './draft-schema.ts';
import {
  type LlmSettings,
  LlmTruncatedError,
  type ModelOptions,
  type NoteModel,
} from './llm-types.ts';
import { buildConversation } from './prompt.ts';

const TOOL_NAME = 'write_note';
/** One retry exists, in writeDraft, and it shows the model its errors. The SDK must not add its own. */
const NO_SDK_RETRIES = 0;

/** Anthropic API: structured output through a forced tool call whose input is the draft. */
export function createAnthropicModel(settings: LlmSettings, options: ModelOptions): NoteModel {
  const client = new Anthropic({
    apiKey: settings.apiKey,
    baseURL: settings.baseUrl ?? null,
    timeout: settings.timeoutMs,
    maxRetries: NO_SDK_RETRIES,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });
  return {
    async draft(move, evidence, feedback) {
      const { system, messages } = buildConversation(move, evidence, feedback);
      const reply = await client.messages.create({
        model: settings.model,
        max_tokens: settings.maxTokens,
        system,
        messages,
        tools: [
          {
            name: TOOL_NAME,
            description: 'Write the note about the move.',
            input_schema: { ...noteDraftJsonSchema, type: 'object' },
          },
        ],
        tool_choice: { type: 'tool', name: TOOL_NAME },
      });
      if (reply.stop_reason === 'max_tokens') throw new LlmTruncatedError();
      return reply.content.find((block) => block.type === 'tool_use')?.input;
    },
  };
}
