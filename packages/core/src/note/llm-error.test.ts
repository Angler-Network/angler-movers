import { describe, expect, it } from 'vitest';
import { providerDetail } from './llm-error.ts';

const upstream = (message: string) =>
  JSON.stringify({ type: 'error', error: { type: 'authentication_error', message } });

describe('providerDetail', () => {
  it.each([
    [
      'a gateway that wraps the upstream answer as tagged JSON text',
      `[claude/claude-haiku-5-5] [401]: ${upstream('OAuth access token has expired. Sign in again.')}`,
      'OAuth access token has expired',
    ],
    [
      'the live gateway body: tagged JSON followed by its own note',
      `[claude/claude-haiku-5-5] [401]: ${JSON.stringify({
        type: 'error',
        error: {
          type: 'authentication_error',
          message: 'OAuth access token has expired. Re-authenticate to continue.',
        },
        request_id: 'req_011',
      })} (reset after 1m 50s)`,
      'OAuth access token has expired',
    ],
    [
      'a JSON text without a tag',
      upstream('OAuth access token has expired.'),
      'OAuth access token has expired',
    ],
    [
      'plain text behind a gateway tag',
      '[claude/x] [429]: Rate limit hit. Try later.',
      'Rate limit hit',
    ],
    ['JSON that holds no message', `[x] [401]: ${JSON.stringify({ type: 'error' })}`, undefined],
    ['JSON that is cut off', '[x] [401]: {"type":"error","error":{"message":"OAuth', undefined],
  ])('reads %s', (_name, message, expected) => {
    expect(providerDetail({ error: { message } }, [])).toBe(expected);
  });

  it('cuts a long sentence at a word, not in the middle of one', () => {
    const detail = providerDetail({ error: { message: `${'abcdefghi '.repeat(40)}end.` } }, []);
    expect(detail).toMatch(/^(?:abcdefghi ){1,}abcdefghi\.\.\.$/);
  });
});
