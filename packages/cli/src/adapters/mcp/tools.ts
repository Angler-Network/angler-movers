import {
  type Config,
  countOlder,
  createEarlyActive,
  earlyActiveMarkdown,
  earlyActiveNoteSchema,
  earlyActiveTerminal,
  evidenceSchema,
  type Move,
  moveSchema,
  noteSchema,
  olderNotRead,
  type Pipeline,
  priceAfterUpdated,
  rankNotes,
  rankRules,
  recordedMoves,
  recordedSymbols,
  renderNote,
  repeatMarkdown,
  repeatReportSchema,
  repeatTerminal,
  resultAcross,
  resultText,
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
/** The text of these tools is the layout of the terminal; this asks for the Markdown with a link on every figure. */
const markdown = z
  .boolean()
  .optional()
  .describe(
    'Return Markdown with a link on every figure, instead of the plain layout with numbered sources',
  );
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
      { coingeckoUrl: config.attribution.coingeckoUrl, solana: config.solana },
    );
  const { coingeckoUrl } = config.attribution;
  /** The headline, the sentences in plain words and the numbered sources, or the Markdown with a link on every figure. */
  const moveText = (note: Parameters<typeof renderNote>[0], asMarkdown: boolean | undefined) =>
    asMarkdown
      ? renderNote(note, 'markdown', { coingeckoUrl })
      : terminalMoveNote(note, { coingeckoUrl });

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
        'Explain why a Solana token moved. Returns a short note: the headline, each sentence with the numbers of its sources, and the numbered sources (`markdown: true` gives a link on every figure). The structured result holds every figure. Stores the note.',
      inputSchema: { token, window, markdown },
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
      async ({
        token: query,
        window,
        markdown: asMarkdown,
      }: {
        token: string;
        window?: Move['window'] | undefined;
        markdown?: boolean | undefined;
      }) => {
        const startedAt = Date.now();
        const note = await pipeline.explain(query, window);
        const stored = storedNoteLine(note, startedAt);
        return ok(
          { note },
          stored
            ? `${stored}

${moveText(note, asMarkdown)}`
            : moveText(note, asMarkdown),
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
      description:
        'The stored move notes, newest first: id, token, change and headline. `whoKnewResult` is one line across all stored Who knew notes: the news range, how many showed unusual buying or selling before the news, how many could not be rated, and the median price change after each unusual group.',
      outputSchema: { notes: z.array(noteSummarySchema), whoKnewResult: z.string() },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    guard(secrets, async () => {
      const notes = (await pipeline.store.list()).map(noteSummary);
      const older = await pipeline.store.olderCount();
      const whoKnewResult = resultText(
        resultAcross(rankNotes(await whoKnew.list(), rankRules(config))),
        config.whoKnew.afterHorizonSec,
      );
      return ok(
        { notes, whoKnewResult },
        withOlder(attributed(`${whoKnewResult}\n\n${notesMarkdown(notes)}`, config), older),
      );
    }),
  );

  server.registerTool(
    'get_note',
    {
      title: 'Get a note',
      description:
        'One stored note by id: the headline, each sentence with the numbers of its sources, and the numbered sources (`markdown: true` gives a link on every figure).',
      inputSchema: {
        id: z.string().min(1).describe('Note id, from list_notes or explain_token'),
        markdown,
      },
      outputSchema: { note: noteSchema },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    guard(
      secrets,
      async ({ id, markdown: asMarkdown }: { id: string; markdown?: boolean | undefined }) => {
        const note = await pipeline.store.get(id);
        if (!note)
          throw new NoteNotFoundError(`No note with id ${id}. Call list_notes for the ids.`);
        return ok({ note }, moveText(note, asMarkdown));
      },
    ),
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
        'Wallets that were among the largest buyers before the publication of more than one news item, from the stored Who knew notes. Each event has its USD bought, its largest transaction, the window before publication and whether the trade data holds the whole window. It shows what the data holds, not who owns a wallet or why it bought. Also returns the windows of every note read. The text is the finding first, a table and numbered sources (`markdown: true` gives the Markdown with links).',
      inputSchema: { markdown },
      outputSchema: { report: repeatReportSchema },
      annotations: READ_ONLY,
    },
    guard(secrets, async ({ markdown: asMarkdown }: { markdown?: boolean | undefined }) => {
      const report = await whoKnew.repeatBuyers();
      const { whoKnew: older } = await countOlder(config);
      return ok(
        { report },
        withOlder(
          (asMarkdown ? repeatMarkdown : repeatTerminal)(report, { coingeckoUrl }),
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
        'Stored notes about wallets that were among the largest buyers before more than one news item and are buying a token now while the Angler feed holds no item for it. Each note has the purchases (USD, transaction, time), the earlier events, the Angler check and the buffered window covered. Only pools the agent buffers are read. It shows what the data holds, not who owns a wallet or why it traded. Also returns how many wallets are watched. The text is the result first, then each note with numbered sources (`markdown: true` gives the Markdown with links).',
      inputSchema: { markdown },
      outputSchema: { notes: z.array(earlyActiveNoteSchema), watched: z.number().int() },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    guard(secrets, async ({ markdown: asMarkdown }: { markdown?: boolean | undefined }) => {
      const notes = await early.list();
      const watched = await early.watched();
      const { early: older } = await countOlder(config);
      return ok(
        { notes, watched },
        withOlder(
          (asMarkdown ? earlyActiveMarkdown : earlyActiveTerminal)(notes, {
            coingeckoUrl,
            watched,
            demo: config.demoMode,
          }),
          older,
        ),
      );
    }),
  );
}
