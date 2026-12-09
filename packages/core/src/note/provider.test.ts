import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../config.ts';
import { failureLine } from '../failure.ts';
import { createNoteModel, LlmTruncatedError } from './provider.ts';
import { EVIDENCE, MOVE } from './testdata/evidence.ts';

const draft = {
  headline: 'The token jumped {e1}',
  sentences: [{ text: 'The price is {e2}.', evidence: ['e2'] }],
};
const feedback = { previous: draft, issues: [{ where: 'headline' as const, problem: 'bad.' }] };

function llmConfig(provider: 'openai' | 'anthropic', baseUrl?: string) {
  return loadConfig({
    DEMO_MODE: 'false',
    COINGECKO_API_KEY: 'cg-test',
    LLM_PROVIDER: provider,
    LLM_API_KEY: 'key-test',
    LLM_MODEL: 'model-test',
    ...(baseUrl ? { LLM_BASE_URL: baseUrl } : {}),
  }).llm;
}

/** Stands in for the network: records the request, answers with a canned body. */
function stubFetch(body: unknown) {
  const fetchMock = vi.fn<typeof fetch>(async () => Response.json(body));
  const lastRequest = async () => {
    const [input, init] = fetchMock.mock.calls[0] ?? [];
    return { url: String(input), body: JSON.parse(String(init?.body)) };
  };
  return { fetch: fetchMock, lastRequest };
}

describe('createNoteModel', () => {
  it('asks an OpenAI-compatible endpoint for a strict JSON Schema reply and returns the parsed draft', async () => {
    const stub = stubFetch({
      choices: [
        {
          index: 0,
          finish_reason: 'stop',
          message: { role: 'assistant', content: JSON.stringify(draft) },
        },
      ],
    });
    const model = createNoteModel(llmConfig('openai', 'https://llm.example.com/v1'), {
      fetch: stub.fetch,
    });
    expect(await model.draft(MOVE, EVIDENCE, feedback)).toEqual(draft);
    const request = await stub.lastRequest();
    expect(request.url).toBe('https://llm.example.com/v1/chat/completions');
    expect(request.body.model).toBe('model-test');
    expect(request.body.stream).toBe(false);
    expect(request.body.response_format).toMatchObject({
      type: 'json_schema',
      json_schema: { strict: true, schema: { required: ['headline', 'sentences'] } },
    });
    expect(request.body.messages.map((m: { role: string }) => m.role)).toEqual([
      'system',
      'user',
      'assistant',
      'user',
    ]);
  });

  it('forces a tool call on the Anthropic API and returns the tool input', async () => {
    const stub = stubFetch({
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: 'model-test',
      stop_reason: 'tool_use',
      content: [{ type: 'tool_use', id: 'tu_1', name: 'write_note', input: draft }],
      usage: { input_tokens: 1, output_tokens: 1 },
    });
    const model = createNoteModel(llmConfig('anthropic', 'https://llm.example.com'), {
      fetch: stub.fetch,
    });
    expect(await model.draft(MOVE, EVIDENCE)).toEqual(draft);
    const request = await stub.lastRequest();
    expect(request.url).toBe('https://llm.example.com/v1/messages');
    expect(request.body.tool_choice).toEqual({ type: 'tool', name: 'write_note' });
    expect(request.body.tools[0].input_schema).toMatchObject({ type: 'object' });
    expect(request.body.system).toContain('Solana');
  });

  it.each(['openai', 'anthropic'] as const)(
    'names the language model when %s rejects the key or cannot be reached',
    async (provider) => {
      const rejected = vi.fn<typeof fetch>(async () => new Response('', { status: 401 }));
      const refused = vi.fn<typeof fetch>(async () => {
        throw new TypeError('fetch failed');
      });
      const lines = await Promise.all(
        [rejected, refused].map((fetchMock) =>
          createNoteModel(llmConfig(provider, 'https://llm.example.com'), { fetch: fetchMock })
            .draft(MOVE, EVIDENCE)
            .catch(failureLine),
        ),
      );
      expect(lines).toEqual([
        'The language model rejected the key (HTTP 401). Check LLM_API_KEY, LLM_MODEL and LLM_BASE_URL (most servers need the path /v1).',
        'The language model could not be reached. Check LLM_BASE_URL.',
      ]);
    },
  );

  it.each([
    [
      'openai',
      { error: { message: 'OAuth access token has expired. Re-authenticate to continue.' } },
    ],
    [
      'anthropic',
      {
        type: 'error',
        error: {
          type: 'api_error',
          message: 'OAuth access token has expired. Re-authenticate to continue.',
        },
      },
    ],
  ] as const)(
    'quotes the first sentence of the %s error message, and nothing else of the answer',
    async (provider, body) => {
      const fetchMock = vi.fn<typeof fetch>(async () => Response.json(body, { status: 503 }));
      const line = await createNoteModel(llmConfig(provider, 'https://llm.example.com'), {
        fetch: fetchMock,
      })
        .draft(MOVE, EVIDENCE)
        .catch(failureLine);
      expect(line).toBe(
        'The language model is not answering (HTTP 503): OAuth access token has expired.',
      );
    },
  );

  it.each([
    'Bad key key-test for the request.',
    'Cannot reach https://llm.example.com/v1 right now.',
  ])('drops a provider message that names the key or a URL: %s', async (message) => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      Response.json({ error: { message } }, { status: 503 }),
    );
    const line = await createNoteModel(llmConfig('openai', 'https://llm.example.com'), {
      fetch: fetchMock,
    })
      .draft(MOVE, EVIDENCE)
      .catch(failureLine);
    expect(line).toBe('The language model is not answering (HTTP 503). Run again later.');
  });

  it('reports a reply cut at the output limit instead of a broken draft', async () => {
    const openai = stubFetch({
      choices: [
        { index: 0, finish_reason: 'length', message: { role: 'assistant', content: '{"head' } },
      ],
    });
    await expect(
      createNoteModel(llmConfig('openai'), { fetch: openai.fetch }).draft(MOVE, EVIDENCE),
    ).rejects.toBeInstanceOf(LlmTruncatedError);
    const anthropic = stubFetch({
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: 'model-test',
      stop_reason: 'max_tokens',
      content: [],
      usage: { input_tokens: 1, output_tokens: 1 },
    });
    await expect(
      createNoteModel(llmConfig('anthropic'), { fetch: anthropic.fetch }).draft(MOVE, EVIDENCE),
    ).rejects.toBeInstanceOf(LlmTruncatedError);
  });

  it.each(['openai', 'anthropic'] as const)(
    'makes one HTTP call per attempt on %s, with no SDK retry',
    async (provider) => {
      const fetchMock = vi.fn<typeof fetch>(async () => new Response('{}', { status: 500 }));
      const model = createNoteModel(llmConfig(provider), { fetch: fetchMock });
      await expect(model.draft(MOVE, EVIDENCE)).rejects.toThrow();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );
});
