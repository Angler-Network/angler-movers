import {
  type Config,
  evidenceSchema,
  type Move,
  moveSchema,
  noteSchema,
  type Pipeline,
  renderNote,
} from '@angler-movers/core';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  attributed,
  evidenceMarkdown,
  movesMarkdown,
  noteSummary,
  noteSummarySchema,
  notesMarkdown,
} from './markdown.ts';
import { guard, ok } from './result.ts';

export class NoteNotFoundError extends Error {
  override name = 'NoteNotFoundError';
}

export type ToolContext = {
  config: Config;
  pipeline: Pipeline;
  /** Values that must never leave the process in a result. */
  secrets: readonly string[];
  warn: (message: string) => void;
};

const READ_ONLY = { readOnlyHint: true, openWorldHint: true } as const;
const token = z
  .string()
  .min(1)
  .describe('Token symbol (for example a ticker) or Solana mint address');

/** Each tool calls one pipeline function and renders its result; the logic stays in core. */
export function registerTools(server: McpServer, ctx: ToolContext): void {
  const { config, pipeline, secrets, warn } = ctx;
  const markdownNote = (note: Parameters<typeof renderNote>[0]) =>
    renderNote(note, 'markdown', { coingeckoUrl: config.attribution.coingeckoUrl });

  server.registerTool(
    'detect_moves',
    {
      title: 'Detect moves',
      description:
        'Scan Coingecko for Solana tokens that moved sharply and were not reported yet. Read-only: a move is not marked as seen, so the same call can list it again.',
      outputSchema: { moves: z.array(moveSchema) },
      annotations: READ_ONLY,
    },
    guard(secrets, async () => {
      const { moves }: { moves: Move[] } = await pipeline.detect(warn);
      return ok({ moves }, attributed(movesMarkdown(moves), config));
    }),
  );

  server.registerTool(
    'explain_token',
    {
      title: 'Explain a token move',
      description:
        'Explain why a Solana token moved. Returns a short note in which every figure links to its source, and stores the note.',
      inputSchema: { token },
      outputSchema: { note: noteSchema },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    guard(secrets, async ({ token: query }: { token: string }) => {
      const note = await pipeline.explain(query);
      return ok({ note }, markdownNote(note));
    }),
  );

  server.registerTool(
    'get_evidence',
    {
      title: 'Get evidence',
      description:
        'The numbered facts (e1, e2, ...) a note about this token is built from, each with its source link. Nothing is stored.',
      inputSchema: { token },
      outputSchema: { move: moveSchema, evidence: z.array(evidenceSchema) },
      annotations: READ_ONLY,
    },
    guard(secrets, async ({ token: query }: { token: string }) => {
      const { move, evidence } = await pipeline.evidence(query);
      return ok({ move, evidence }, attributed(evidenceMarkdown(move, evidence), config));
    }),
  );

  server.registerTool(
    'list_notes',
    {
      title: 'List notes',
      description: 'The stored notes, newest first: id, token, change and headline.',
      outputSchema: { notes: z.array(noteSummarySchema) },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    guard(secrets, async () => {
      const notes = (await pipeline.store.list()).map(noteSummary);
      return ok({ notes }, attributed(notesMarkdown(notes), config));
    }),
  );

  server.registerTool(
    'get_note',
    {
      title: 'Get a note',
      description: 'One stored note by id, with every figure linked to its source.',
      inputSchema: { id: z.string().min(1).describe('Note id, from list_notes or explain_token') },
      outputSchema: { note: noteSchema },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    guard(secrets, async ({ id }: { id: string }) => {
      const note = await pipeline.store.get(id);
      if (!note) throw new NoteNotFoundError(`No note with id ${id}. Call list_notes for the ids.`);
      return ok({ note }, markdownNote(note));
    }),
  );
}
