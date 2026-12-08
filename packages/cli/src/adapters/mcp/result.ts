import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { errorLine } from '../../errors.ts';

/** The structured data for a program and the Markdown for a person, in one result. */
export function ok(structured: Record<string, unknown>, markdown: string): CallToolResult {
  return { content: [{ type: 'text', text: markdown }], structuredContent: structured };
}

/**
 * Turns a thrown error into a tool error: one line, no stack, no secret. The model sees the message
 * and can tell the user; a thrown error would reach the client as a protocol failure instead.
 */
export function guard<Args>(
  secrets: readonly string[],
  handler: (args: Args) => Promise<CallToolResult>,
): (args: Args) => Promise<CallToolResult> {
  return async (args) => {
    try {
      return await handler(args);
    } catch (error) {
      return { content: [{ type: 'text', text: errorLine(error, secrets) }], isError: true };
    }
  };
}
