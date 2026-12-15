import {
  type Config,
  countOlder,
  moveSummary,
  moveSummarySchema,
  moveView,
  moveViewFields,
  type NoteStore,
  newsTitleText,
  noteSchema,
  olderNotRead,
  pageOf,
  priceAfterUpdated,
  queryWhoKnew,
  rankNotes,
  rankRules,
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
import { withOlder } from '../older-line.ts';
import { attributed, notesMarkdown } from './markdown.ts';
import { guard, ok } from './result.ts';

class NoteNotFoundError extends Error {
  override name = 'NoteNotFoundError';
}

export type StoreToolContext = {
  config: Config;
  moves: Pick<NoteStore, 'list' | 'get' | 'olderCount'>;
  whoKnew: WhoKnew;
  /** Values that must never leave the process in a result. */
  secrets: readonly string[];
};

/** The text of these tools is the layout of the terminal; this asks for the Markdown with a link on every figure. */
export const markdown = z
  .boolean()
  .optional()
  .describe(
    'Return Markdown with a link on every figure, instead of the plain layout with numbered sources',
  );

const WHO_KNEW =
  'Call it for the full note of a news item (news id, digits) or all notes of a token (symbol or mint): the verdict, buy and sell volume, wallets and the largest buyers (each linked to an explorer), the price after, the window the trade data covers and the page. It shows what the data holds, not why anyone traded. A token with no note gets an answer, not an error. To browse or rank events use list_who_knew.';
const WHO_KNEW_LIVE =
  'A stored note is a store read. A news id with no stored note is read from Angler and analysed now and stored: about 10 to 20 CoinGecko calls and a few Solana RPC calls, 10 to 40 s.';
const WHO_KNEW_STORED =
  'Stored notes only: a news id with no note is not analysed. Reads the store only.';

/**
 * The tools that read the stored notes. `live` adds what may call outside services or write: a
 * news id with no note is analysed by `who_knew`, and the older tool names stay as aliases. Without
 * it the tools only read the store, as the public HTTP endpoint needs.
 */
export function registerStoreTools(
  server: McpServer,
  context: StoreToolContext,
  { live }: { live: boolean },
): void {
  registerListMoves(server, context, live);
  registerGetMove(server, context, live);
  registerListWhoKnew(server, context);
  registerWhoKnew(server, context, live);
  registerRepeatBuyers(server, context);
}

/** The headline, the sentences in plain words and the numbered sources, or the Markdown with a link on every figure. */
function moveText(
  { config }: StoreToolContext,
  note: Parameters<typeof renderNote>[0],
  asMarkdown: boolean | undefined,
) {
  const { coingeckoUrl } = config.attribution;
  return asMarkdown
    ? renderNote(note, 'markdown', { coingeckoUrl })
    : terminalMoveNote(note, { coingeckoUrl });
}

/** The verdict, a table, the buyers and the numbered sources: short for a model's context. The structured result holds every figure. */
function whoKnewText({ config }: StoreToolContext, note: WhoKnewNote) {
  return terminalNote(
    note,
    { ratio: config.whoKnew.unusualRatio, minUsd: config.whoKnew.unusualMinUsd },
    { coingeckoUrl: config.attribution.coingeckoUrl, solana: config.solana },
  );
}

function registerListMoves(
  server: McpServer,
  { config, moves, whoKnew, secrets }: StoreToolContext,
  live: boolean,
): void {
  const base = config.noteBaseUrl;
  const listMoves = guard(secrets, async () => {
    const notes = (await moves.list()).map((note) => moveSummary(note, base));
    const older = await moves.olderCount();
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
  if (live)
    server.registerTool(
      'list_notes',
      {
        title: 'List notes (deprecated)',
        description: `Deprecated: use list_move_notes. ${LIST_MOVES}`,
        ...listMovesSpec,
      },
      listMoves,
    );
}

function registerGetMove(server: McpServer, context: StoreToolContext, live: boolean): void {
  const { config, moves, secrets } = context;
  const base = config.noteBaseUrl;
  const getMove = guard(
    secrets,
    async ({ id, markdown: asMarkdown }: { id: string; markdown?: boolean | undefined }) => {
      const note = await moves.get(id);
      if (!note)
        throw new NoteNotFoundError(`No note with id ${id}. Call list_move_notes for the ids.`);
      const { url } = pageOf(`/notes/${note.id}`, base);
      const text = moveText(context, note, asMarkdown);
      return ok({ note: moveView(note, base, config) }, url ? `${text}\n\nPage: ${url}` : text);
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
        ...moveViewFields,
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
  if (live)
    server.registerTool(
      'get_note',
      {
        title: 'Get a note (deprecated)',
        description: `Deprecated: use get_move_note. ${GET_MOVE}`,
        ...getMoveSpec,
      },
      getMove,
    );
}

function registerListWhoKnew(
  server: McpServer,
  { config, whoKnew, secrets }: StoreToolContext,
): void {
  const base = config.noteBaseUrl;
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
          `- ${note.token.symbol}, ${note.verdict?.label ?? 'no trades'}: ${newsTitleText(note.news)} (${note.news.publishedAt}). ${note.verdict?.text ?? 'No pool of the token holds a trade in the window.'} Id ${note.id}${note.url ? `, ${note.url}` : ''}`,
      );
      const head = `${page.total} ${page.total === 1 ? 'note matches' : 'notes match'}; ${page.notes.length} shown${page.nextOffset === undefined ? '' : `, next offset ${page.nextOffset}`}.`;
      return ok({ ...page }, attributed([head, ...lines].join('\n'), config));
    }),
  );
}

function registerWhoKnew(server: McpServer, context: StoreToolContext, live: boolean): void {
  const { config, whoKnew, secrets } = context;
  const base = config.noteBaseUrl;
  server.registerTool(
    'who_knew',
    {
      title: 'Who knew? Trades before a news item',
      description: `${WHO_KNEW} ${live ? WHO_KNEW_LIVE : WHO_KNEW_STORED}`,
      inputSchema: {
        query: z.string().min(1).describe('A news id (digits), or a token symbol or Solana mint'),
      },
      outputSchema: { notes: z.array(whoKnewViewSchema) },
      annotations: live
        ? { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true }
        : { readOnlyHint: true, openWorldHint: false },
    },
    guard(secrets, async ({ query }: { query: string }) => {
      const notes = await whoKnew.find(query, { fetch: live }).catch((error: unknown) => {
        if (!(error instanceof WhoKnewNotFoundError)) throw error;
        return error.message;
      });
      if (typeof notes === 'string') return ok({ notes: [] }, notes);
      const page = (note: WhoKnewNote) => pageOf(whoKnewPath(note.id), base).url;
      return ok(
        { notes: notes.map((note) => whoKnewView(note, config, base)) },
        notes
          .map((note) =>
            [
              whoKnewText(context, note),
              priceAfterUpdated(note),
              page(note) && `Page: ${page(note)}`,
            ]
              .filter(Boolean)
              .join('\n\n'),
          )
          .join('\n\n---\n\n'),
      );
    }),
  );
}

function registerRepeatBuyers(
  server: McpServer,
  { config, whoKnew, secrets }: StoreToolContext,
): void {
  const { coingeckoUrl } = config.attribution;
  server.registerTool(
    'repeat_early_buyers',
    {
      title: 'Repeat early buyers',
      description:
        'Wallets that were among the largest buyers before the publication of more than one news item, from the stored Who knew notes. Each event has its USD bought, its largest transaction, the window before publication and whether the trade data holds the whole window. It shows what the data holds, not who owns a wallet or why it bought. Also returns the windows of every note read. The text is the finding first, a table and numbered sources (`markdown: true` gives the Markdown with links). Reads the store only.',
      inputSchema: { markdown },
      outputSchema: { report: repeatReportSchema },
      annotations: { readOnlyHint: true, openWorldHint: false },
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
}
