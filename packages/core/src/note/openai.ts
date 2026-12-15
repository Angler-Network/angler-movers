import OpenAI from 'openai';
import { LlmIdleError } from './connection.ts';
import { noteDraftJsonSchema } from './draft-schema.ts';
import {
  type LlmSettings,
  LlmTruncatedError,
  type ModelOptions,
  type NoteModel,
} from './llm-types.ts';
import { buildConversation } from './prompt.ts';

const SCHEMA_NAME = 'note_draft';

type Conversation = OpenAI.Chat.Completions.ChatCompletionMessageParam[];
/** What a reply holds once it is complete, streamed or not. */
type Reply = { content: string; refused: boolean; finish: string | undefined };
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
  const responseFormat = {
    type: 'json_schema' as const,
    json_schema: { name: SCHEMA_NAME, strict: true, schema: noteDraftJsonSchema },
  };

  /** One JSON body; a gateway that streams unless told not to is told not to. */
  async function whole(messages: Conversation): Promise<Reply> {
    const completion = await client.chat.completions.create({
      model: settings.model,
      stream: false,
      messages,
      response_format: responseFormat,
    });
    const choice = completion.choices[0];
    return {
      content: choice?.message?.content ?? '',
      refused: Boolean(choice?.message?.refusal),
      finish: choice?.finish_reason ?? undefined,
    };
  }

  /**
   * The reply in parts, joined as they come. The SDK timeout ends when the answer starts; from then
   * on `timeoutMs` is the longest gap between two parts, so a slow but live reply is never cut and a
   * stalled one ends as a connection failure that the caller tries again.
   */
  async function streamed(messages: Conversation): Promise<Reply> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort(), settings.timeoutMs);
    };
    const reply: Reply = { content: '', refused: false, finish: undefined };
    try {
      arm();
      const stream = await client.chat.completions.create(
        { model: settings.model, stream: true, messages, response_format: responseFormat },
        { signal: controller.signal },
      );
      for await (const chunk of stream) {
        arm();
        const choice = chunk.choices[0];
        reply.content += choice?.delta?.content ?? '';
        if (choice?.delta?.refusal) reply.refused = true;
        if (choice?.finish_reason) reply.finish = choice.finish_reason;
      }
      // The SDK ends the stream quietly when its request is aborted: an idle stream is not a reply.
      if (controller.signal.aborted) throw new LlmIdleError(settings.timeoutMs);
      return reply;
    } catch (error) {
      if (controller.signal.aborted) throw new LlmIdleError(settings.timeoutMs);
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async draft(move, evidence, feedback) {
      const { system, messages } = buildConversation(move, evidence, feedback);
      const conversation: Conversation = [{ role: 'system', content: system }, ...messages];
      const reply = settings.stream ? await streamed(conversation) : await whole(conversation);
      if (reply.finish === 'length') throw new LlmTruncatedError();
      if (reply.refused) throw new Error('The model refused to write the note.');
      try {
        return JSON.parse(reply.content);
      } catch {
        return reply.content;
      }
    },
  };
}
