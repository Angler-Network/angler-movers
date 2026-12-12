import {
  type Config,
  countOlder,
  createEarlyActive,
  earlyActiveNoteSchema,
  earlyActiveTerminal,
  evidenceSchema,
  type Move,
  moveSchema,
  noteSchema,
  olderNotRead,
  type Pipeline,
  priceAfterUpdated,
  recordedMoves,
  recordedSymbols,
  repeatReportSchema,
  repeatTerminal,
  terminalMoveNote,
  terminalNote,
  type WhoKnew,
  type WhoKnewNote,
  WhoKnewNotFoundError,
  whoKnewNoteSchema,
} from '@angler-movers/core';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { withOlder } from '../../older.ts';
import { storedNoteLine } from '../../stored-note.ts';
import {
  attributed,
  evidenceMarkdown,
  movesMarkdown,
  noteSummary,
  noteSummarySchema,
  notesMarkdown,
} from './markdown.ts';
import { guard, ok } from './result.ts';

class NoteNotFoundError extends Error {
  override name = 'NoteNotFoundError';
}

export type ToolContext = {
  config: Config;
  pipeline: Pipeline;
  whoKnew: WhoKnew;
  /** Values that must never leave the process in a result. */
  secrets: readonly string[];
  warn: (message: string) => void;
};

const READ_ONLY = { readOnlyHint: true, openWorldHint: true } as const;
const token = z
  .string()
  .min(1)
  .describe('Token symbol (for example a ticker) or Solana mint address');
const window = moveSchema.shape.window
  .optional()
  .describe("Window of the price change to explain; the token's largest change when omitted");

/** Each tool calls one pipeline function and renders its result; the logic stays in core. */
export function registerTools(server: McpServer, ctx: ToolContext): void {
  const { config, pipeline, whoKnew, secrets, warn } = ctx;
  /** The verdict, a table, the buyers and the numbered sources: short for a model's context. The structured result holds every figure. */
  const whoKnewText = (note: WhoKnewNote) =>
    terminalNote(
      note,
      { ratio: config.whoKnew.unusualRatio, minUsd: config.whoKnew.unusualMinUsd },
      { coingeckoUrl: config.attribution.coingeckoUrl },
    );
  /** The headline, the sentences in plain words and the numbered sources: the layout of the terminal. */
  const moveText = (note: Parameters<typeof terminalMoveNote>[0]) =>
    terminalMoveNote(note, { coingeckoUrl: config.attribution.coingeckoUrl });

  server.registerTool(
    'detect_moves',
    {
      title: 'Detect moves',
      description:
        'Scan CoinGecko for Solana tokens that moved sharply and were not reported yet. Read-only: a move is not marked as seen, so the same call can list it again.',
      outputSchema: { moves: z.array(moveSchema) },
      annotations: READ_ONLY,
    },
    guard(secrets, async () => {
      const detected: { moves: Move[] } = await pipeline.detect(warn);
      if (!config.demoMode) {
        return ok({ moves: detected.moves }, attributed(movesMarkdown(detected.moves), config));
      }
      const { moves, left } = await recordedMoves(config, detected.moves);
      const symbols = (await recordedSymbols(config)).join(', ');
      const hint = `\n\nDemo mode: only the recorded tokens are listed (${symbols}), because explain_token answers for them only.${left > 0 ? ` ${left} more ${left === 1 ? 'mover has' : 'movers have'} no recording and ${left === 1 ? 'is' : 'are'} left out.` : ''}`;
      return ok({ moves }, `${attributed(movesMarkdown(moves), config)}${hint}`);
    }),
  );

  server.registerTool(
    'explain_token',
    {
      title: 'Explain a token move',
      description:
        'Explain why a Solana token moved. Returns a short note in which every figure links to its source, and stores the note.',
      inputSchema: { token, window },
      outputSchema: { note: noteSchema },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    guard(
      secrets,
      async ({ token: query, window }: { token: string; window?: Move['window'] | undefined }) => {
        const startedAt = Date.now();
        const note = await pipeline.explain(query, window);
        const stored = storedNoteLine(note, startedAt);
        return ok(
          { note },
          stored
            ? `${stored}

${moveText(note)}`
            : moveText(note),
        );
      },
    ),
  );

  server.registerTool(
    'get_evidence',
    {
      title: 'Get evidence',
      description:
        'The numbered facts (e1, e2, ...) a note about this token is built from, each with its source link. Nothing is stored.',
      inputSchema: { token, window },
      outputSchema: { move: moveSchema, evidence: z.array(evidenceSchema) },
      annotations: READ_ONLY,
    },
    guard(
      secrets,
      async ({ token: query, window }: { token: string; window?: Move['window'] | undefined }) => {
        const { move, evidence } = await pipeline.evidence(query, window);
        return ok({ move, evidence }, attributed(evidenceMarkdown(move, evidence), config));
      },
    ),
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
      const older = await pipeline.store.olderCount();
      return ok({ notes }, withOlder(attributed(notesMarkdown(notes), config), older));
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
      return ok({ note }, moveText(note));
    }),
  );

  server.registerTool(
    'who_knew',
    {
      title: 'Who knew? Trades before a news item',
      description:
        'The notes about what was bought and sold in the top pools of a Solana token before a news item about it was published: buy and sell volume, wallets and the largest buyers (each linked to an explorer), the price after, and the time window the trade data covers. It shows what the data holds, not why anyone traded. Give a news id (digits) or a token symbol or mint. A news id with no stored note is read from Angler, analysed now and stored, as `movers whoknew <news-id>` does. A token with no note gets an answer, not an error: CoinGecko knows no such token, or the Angler feed holds no item about it that passes the subject rule, or it holds some and they are named.',
      inputSchema: {
        query: z.string().min(1).describe('A news id (digits), or a token symbol or Solana mint'),
      },
      outputSchema: { notes: z.array(whoKnewNoteSchema) },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    guard(secrets, async ({ query }: { query: string }) => {
      const notes = await whoKnew.find(query).catch((error: unknown) => {
        if (!(error instanceof WhoKnewNotFoundError)) throw error;
        return error.message;
      });
      if (typeof notes === 'string') return ok({ notes: [] }, notes);
      return ok(
        { notes },
        notes
          .map((note) => `${whoKnewText(note)}\n\n${priceAfterUpdated(note)}`.trimEnd())
          .join('\n\n---\n\n'),
      );
    }),
  );

  server.registerTool(
    'repeat_early_buyers',
    {
      title: 'Repeat early buyers',
      description:
        'Wallets that were among the largest buyers before the publication of more than one news item, from the stored Who knew notes. Each event has its USD bought, its largest transaction, the window before publication and whether the trade data holds the whole window. It shows what the data holds, not who owns a wallet or why it bought. Also returns the windows of every note read.',
      outputSchema: { report: repeatReportSchema },
      annotations: READ_ONLY,
    },
    guard(secrets, async () => {
      const report = await whoKnew.repeatBuyers();
      const { whoKnew: older } = await countOlder(config);
      return ok(
        { report },
        withOlder(
          repeatTerminal(report, { coingeckoUrl: config.attribution.coingeckoUrl }),
          olderNotRead(report, older),
        ),
      );
    }),
  );

  const early = createEarlyActive(config, whoKnew, undefined, warn);
  server.registerTool(
    'early_buyers_active',
    {
      title: 'Early buyers are active',
      description:
        'Stored notes about wallets that were among the largest buyers before more than one news item and are buying a token now while the Angler feed holds no item for it. Each note has the purchases (USD, transaction, time), the earlier events, the Angler check and the buffered window covered. Only pools the agent buffers are read: CoinGecko has no wallet stream. It shows what the data holds, not who owns a wallet or why it traded. Also returns how many wallets are watched.',
      outputSchema: { notes: z.array(earlyActiveNoteSchema), watched: z.number().int() },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    guard(secrets, async () => {
      const notes = await early.list();
      const watched = await early.watched();
      const { early: older } = await countOlder(config);
      return ok(
        { notes, watched },
        withOlder(
          earlyActiveTerminal(notes, {
            coingeckoUrl: config.attribution.coingeckoUrl,
            watched,
            demo: config.demoMode,
          }),
          older,
        ),
      );
    }),
  );
}
