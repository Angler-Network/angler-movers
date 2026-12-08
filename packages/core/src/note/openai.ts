import OpenAI from 'openai';
import { noteDraftJsonSchema } from './draft-schema.ts';
import { buildConversation } from './prompt.ts';
import {
  type LlmSettings,
  LlmTruncatedError,
  type ModelOptions,
  type NoteModel,
} from './provider.ts';

const SCHEMA_NAME = 'note_draft';
/** One retry exists, in writeDraft, and it shows the model its errors. The SDK must not add its own. */
const NO_SDK_RETRIES = 0;

/** Any OpenAI-compatible endpoint: structured output through a strict JSON Schema response format. */
export function createOpenAiModel(settings: LlmSettings, options: ModelOptions): NoteModel {
  const client = new OpenAI({
    apiKey: settings.apiKey,
    baseURL: settings.baseUrl ?? null,
    timeout: settings.timeoutMs,
    maxRetries: NO_SDK_RETRIES,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });
  return {
    async draft(move, evidence, feedback) {
      const { system, messages } = buildConversation(move, evidence, feedback);
      const completion = await client.chat.completions.create({
        model: settings.model,
        // Some OpenAI-compatible gateways stream unless told not to; the parser below needs one JSON body.
        stream: false,
        messages: [{ role: 'system', content: system }, ...messages],
        response_format: {
          type: 'json_schema',
          json_schema: { name: SCHEMA_NAME, strict: true, schema: noteDraftJsonSchema },
        },
      });
      const choice = completion.choices[0];
      if (choice?.finish_reason === 'length') throw new LlmTruncatedError();
      const message = choice?.message;
      if (message?.refusal) throw new Error('The model refused to write the note.');
      const content = message?.content ?? '';
      try {
        return JSON.parse(content);
      } catch {
        return content;
      }
    },
  };
}
