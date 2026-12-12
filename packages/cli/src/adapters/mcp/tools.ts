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
  moveSummary,
  moveSummarySchema,
  moveView,
  noteSchema,
  olderNotRead,
  type Pipeline,
  pageOf,
  priceAfterUpdated,
  queryWhoKnew,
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
  type WhoKnewQuery,
  whoKnewPageSchema,
  whoKnewPath,
  whoKnewQuerySchema,
  whoKnewView,
  whoKnewViewSchema,
} from '@angler-movers/core';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { withOlder } from '../../older.ts';
import { storedNoteLine } from '../../stored-note.ts';
import { attributed, evidenceMarkdown, movesMarkdown, notesMarkdown } from './markdown.ts';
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
        'Call it to find Solana tokens that moved sharply now and were not reported yet. Read-only: a move is not marked as seen, so the same call can list it again. Calls CoinGecko about 5 times (gainers and losers, trending pools); a few seconds.',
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
        'Call it to explain why a Solana token moved now. Returns a short note: the headline, each sentence with the numbers of its sources, and the numbered sources (`markdown: true` gives a link on every figure). The structured result holds every figure. Stores the note. Calls CoinGecko about 15 to 25 times, the Angler feed once, Solana RPC and the language model; 20 to 60 s.',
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
        'Call it to see the numbered facts (e1, e2, ...) a note about this token would be built from, each with its source link, without writing a note. Nothing is stored. Calls CoinGecko about 15 to 25 times and the Angler feed once; 10 to 30 s.',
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

  const base = config.noteBaseUrl;

  const listMoves = guard(secrets, async () => {
    const notes = (await pipeline.store.list()).map((note) => moveSummary(note, base));
    const older = await pipeline.store.olderCount();
    const whoKnewResult = resultText(
      resultAcross(rankNotes(await whoKnew.list(), rankRules(config))),
      config.whoKnew.afterHorizonSec,
    );
    return ok(
      { notes, whoKnewResult },
      withOlder(attributed(`${whoKnewResult}\n\n${notesMarkdown(notes)}`, config), older),
    );
  });
  const listMovesSpec = {
    outputSchema: { notes: z.array(moveSummarySchema), whoKnewResult: z.string() },
    annotations: { readOnlyHint: true, openWorldHint: false },
  };
  const LIST_MOVES =
    'Call it to see the move notes already written: id, page, token, change and headline, newest first. `whoKnewResult` is one line across all stored Who knew notes: the news range, how many showed unusual buying or selling before the news, how many could not be rated, and the median price change after each unusual group. Reads the store only.';
  server.registerTool(
    'list_move_notes',
    {
      title: 'List move notes',
      description: LIST_MOVES,
      ...listMovesSpec,
    },
    listMoves,
  );
  server.registerTool(
    'list_notes',
    {
      title: 'List notes (deprecated)',
      description: `Deprecated: use list_move_notes. ${LIST_MOVES}`,
      ...listMovesSpec,
    },
    listMoves,
  );

  const getMove = guard(
    secrets,
    async ({ id, markdown: asMarkdown }: { id: string; markdown?: boolean | undefined }) => {
      const note = await pipeline.store.get(id);
      if (!note)
        throw new NoteNotFoundError(`No note with id ${id}. Call list_move_notes for the ids.`);
      const { url } = pageOf(`/notes/${note.id}`, base);
      const text = moveText(note, asMarkdown);
      return ok({ note: moveView(note, base) }, url ? `${text}\n\nPage: ${url}` : text);
    },
  );
  const getMoveSpec = {
    inputSchema: {
      id: z.string().min(1).describe('Note id, from list_move_notes or explain_token'),
      markdown,
    },
    outputSchema: {
      note: noteSchema.extend({
        path: z.string(),
        url: z.url({ protocol: /^https?$/ }).optional(),
      }),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  };
  const GET_MOVE =
    'Call it to read one move note by id: the headline, each sentence with the numbers of its sources, the numbered sources and the page (`markdown: true` gives a link on every figure). Reads the store only.';
  server.registerTool(
    'get_move_note',
    {
      title: 'Get a move note',
      description: GET_MOVE,
      ...getMoveSpec,
    },
    getMove,
  );
  server.registerTool(
    'get_note',
    {
      title: 'Get a note (deprecated)',
      description: `Deprecated: use get_move_note. ${GET_MOVE}`,
      ...getMoveSpec,
    },
    getMove,
  );

  server.registerTool(
    'list_who_knew',
    {
      title: 'List Who knew notes',
      description:
        'Call it to find Who knew events: the strongest of a period, the ones with unusual buying or selling before the news, or the notes of one token. Each result has the verdict (label, the sentence with its figures, USD bought and sold, wallets, price change after, whether the data covers the window), the news and the page. Quote the verdict text; do not compute a new figure. The notes say what traded before publication, never why. Page with `offset` and `nextOffset`. Reads the store only.',
      inputSchema: whoKnewQuerySchema.shape,
      outputSchema: whoKnewPageSchema.shape,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    guard(secrets, async (input: Partial<WhoKnewQuery>) => {
      const query = whoKnewQuerySchema.parse(input);
      const page = queryWhoKnew(await whoKnew.list(), query, config, base);
      const lines = page.notes.map(
        (note) =>
          `- ${note.token.symbol}, ${note.verdict?.label ?? 'no trades'}: ${note.news.title} (${note.news.publishedAt}). ${note.verdict?.text ?? 'No pool of the token holds a trade in the window.'} Id ${note.id}${note.url ? `, ${note.url}` : ''}`,
      );
      const head = `${page.total} ${page.total === 1 ? 'note matches' : 'notes match'}; ${page.notes.length} shown${page.nextOffset === undefined ? '' : `, next offset ${page.nextOffset}`}.`;
      return ok({ ...page }, attributed([head, ...lines].join('\n'), config));
    }),
  );

  server.registerTool(
    'who_knew',
    {
      title: 'Who knew? Trades before a news item',
      description:
        'Call it for the full note of a news item (news id, digits) or all notes of a token (symbol or mint): the verdict, buy and sell volume, wallets and the largest buyers (each linked to an explorer), the price after, the window the trade data covers and the page. It shows what the data holds, not why anyone traded. A token with no note gets an answer, not an error. To browse or rank events use list_who_knew. A stored note is a store read. A news id with no stored note is read from Angler and analysed now and stored: about 10 to 20 CoinGecko calls and a few Solana RPC calls, 10 to 40 s.',
      inputSchema: {
        query: z.string().min(1).describe('A news id (digits), or a token symbol or Solana mint'),
      },
      outputSchema: { notes: z.array(whoKnewViewSchema) },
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
      const page = (note: WhoKnewNote) => pageOf(whoKnewPath(note.id), base).url;
      return ok(
        { notes: notes.map((note) => whoKnewView(note, config, base)) },
        notes
          .map((note) =>
            [whoKnewText(note), priceAfterUpdated(note), page(note) && `Page: ${page(note)}`]
              .filter(Boolean)
              .join('\n\n'),
          )
          .join('\n\n---\n\n'),
      );
    }),
  );

  server.registerTool(
    'repeat_early_buyers',
    {
      title: 'Repeat early buyers',
      description:
        'Wallets that were among the largest buyers before the publication of more than one news item, from the stored Who knew notes. Each event has its USD bought, its largest transaction, the window before publication and whether the trade data holds the whole window. It shows what the data holds, not who owns a wallet or why it bought. Also returns the windows of every note read. The text is the finding first, a table and numbered sources (`markdown: true` gives the Markdown with links). Reads the store only.',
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
      title: 'Early buyers are active (experimental)',
      description:
        'Experimental: the web page of these notes is not shown. Stored notes about wallets that were among the largest buyers before more than one news item and are buying a token now while the Angler feed holds no item for it. Each note has the purchases (USD, transaction, time), the earlier events, the Angler check and the buffered window covered. Only pools the agent buffers are read. It shows what the data holds, not who owns a wallet or why it traded. Also returns how many wallets are watched. The text is the result first, then each note with numbered sources (`markdown: true` gives the Markdown with links). Reads the store only.',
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
