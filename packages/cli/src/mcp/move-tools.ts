import {
  moveSummary,
  moveSummarySchema,
  moveView,
  moveViewFields,
  noteSchema,
  pageOf,
  rankNotes,
  rankRules,
  renderNote,
  resultAcross,
  resultText,
  terminalMoveNote,
} from '@angler-movers/core';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { withOlder } from '../older-line.ts';
import { attributed, notesMarkdown } from './markdown.ts';
import { guard, ok } from './result.ts';
import { markdown, type StoreToolContext } from './store-context.ts';

class NoteNotFoundError extends Error {
  override name = 'NoteNotFoundError';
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

/** The tools of the move notes: the list and one note, with the older names as aliases when `live`. */
export function registerMoveTools(
  server: McpServer,
  context: StoreToolContext,
  live: boolean,
): void {
  registerListMoves(server, context, live);
  registerGetMove(server, context, live);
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
