import { z } from 'zod';
import { noteSchema } from '../data-model.ts';
import { gradeSchema } from '../grade/schema/grade-schema.ts';
import { repeatReportSchema } from '../whoknew/repeat/repeat-schema.ts';
import {
  moveSummarySchema,
  moveViewFields,
  whoKnewPageSchema,
  whoKnewQuerySchema,
  whoKnewViewSchema,
} from './views.ts';
import { walletTrackPageSchema, walletTrackQuerySchema, walletTrackViewSchema } from './wallets.ts';

/** What every JSON item adds to its view: the address of its own JSON. */
const selfField = { self: z.string().describe('The JSON of this item, from the root') };

export const apiWhoKnewPageSchema = whoKnewPageSchema.extend({
  notes: z.array(whoKnewPageSchema.shape.notes.element.extend(selfField)),
  next: z.string().optional().describe('The JSON of the next page; absent on the last page'),
});
export const apiWhoKnewNoteSchema = whoKnewViewSchema.extend(selfField);
export const apiMovesPageSchema = z.object({
  notes: z.array(moveSummarySchema.extend(selfField)),
  total: z.number().int(),
  nextOffset: z.number().int().optional(),
  next: z.string().optional(),
});
export const apiMoveNoteSchema = noteSchema.extend({
  path: z.string(),
  url: z.url({ protocol: /^https?$/ }).optional(),
  ...moveViewFields,
  ...selfField,
});
export const apiWalletsSchema = z.object({ report: repeatReportSchema });
export const apiGradesSchema = z.object({ grades: z.array(gradeSchema) });

export const pageQuerySchema = whoKnewQuerySchema.pick({ limit: true, offset: true });

const errorSchema = z.object({
  error: z.string().describe('What went wrong, in one sentence for a person'),
  code: z
    .enum(['bad_request', 'not_found', 'rate_limited'])
    .describe('The kind of error, for a client to branch on'),
});

type Schema = z.ZodType;

const body = (schema: Schema, description: string) => ({
  description,
  content: {
    'application/json': {
      schema: z.toJSONSchema(schema, { io: 'output', unrepresentable: 'any' }),
    },
  },
});

/** The query parameters of a route, from the zod object that parses them. */
function parameters(schema: z.ZodObject) {
  return Object.entries(schema.shape).map(([name, field]) => ({
    name,
    in: 'query',
    required: false,
    description: (field as Schema).description,
    schema: z.toJSONSchema(field as Schema, { io: 'input', unrepresentable: 'any' }),
  }));
}

const idParameter = (description: string, name = 'id') => ({
  name,
  in: 'path',
  required: true,
  description,
  schema: { type: 'string' },
});

const READS =
  'Reads the stored notes only: no route calls CoinGecko, Angler, Solana or the language model.';

/**
 * The OpenAPI 3.1 document of the read-only JSON routes, built from the same zod schemas that the
 * routes and the MCP tools parse with, so the document cannot drift from the data.
 */
export function openApi(base: string | undefined, version: string) {
  const notFound = { 404: body(errorSchema, 'No such note') };
  const limited = {
    429: body(errorSchema, 'Too many requests from this address; see Retry-After'),
  };
  return {
    openapi: '3.1.0',
    info: {
      title: 'Angler Movers data',
      version,
      description: `What traded in a Solana token's pools before a news item about it, and why tokens moved. Every figure is a stored item with its source. The notes describe buyers before publication; they never say why anyone traded. ${READS}`,
    },
    ...(base && { servers: [{ url: base }] }),
    paths: {
      '/api/who-knew': {
        get: {
          summary: 'Who knew notes, ranked or newest first, with their verdicts',
          parameters: parameters(whoKnewQuerySchema),
          responses: { 200: body(apiWhoKnewPageSchema, 'A page of notes'), ...limited },
        },
      },
      '/api/who-knew/{id}': {
        get: {
          summary:
            'One Who knew note: verdict, figures, evidence with sources, buyers, chart, trades',
          parameters: [idParameter('`<news id>-<mint>`, as in the page address')],
          responses: { 200: body(apiWhoKnewNoteSchema, 'The note'), ...notFound, ...limited },
        },
      },
      '/api/moves': {
        get: {
          summary: 'Move notes, newest first',
          parameters: parameters(pageQuerySchema),
          responses: { 200: body(apiMovesPageSchema, 'A page of move notes'), ...limited },
        },
      },
      '/api/moves/{id}': {
        get: {
          summary: 'One move note with its evidence and sources',
          parameters: [idParameter('The note id, as in the page address')],
          responses: { 200: body(apiMoveNoteSchema, 'The note'), ...notFound, ...limited },
        },
      },
      '/api/wallets': {
        get: {
          summary:
            'Repeat early buyers: wallets among the largest buyers before more than one news item',
          responses: { 200: body(apiWalletsSchema, 'The list and the notes it reads'), ...limited },
        },
      },
      '/api/wallets/track-record': {
        get: {
          summary:
            'Track record before news: for each wallet, in how many notes it was a top net buyer before the publication (n) and in how many the pool price rose in the hour after (k)',
          description:
            'The rate (k / n) is given from `minRateNotes` notes. It counts what the data holds: a price that followed a purchase does not show that the wallet knew anything. Likely market makers and bots are left out unless `includeMarketMakers` is true.',
          parameters: parameters(walletTrackQuerySchema),
          responses: { 200: body(walletTrackPageSchema, 'A page of wallets'), ...limited },
        },
      },
      '/api/wallets/{address}': {
        get: {
          summary: 'The track record of one wallet, with each note it counts',
          parameters: [idParameter('A Solana wallet address', 'address')],
          responses: {
            200: body(walletTrackViewSchema, 'The wallet'),
            404: body(errorSchema, 'No stored note lists this wallet as a top net buyer'),
            ...limited,
          },
        },
      },
      '/api/grades': {
        get: {
          summary: 'The track record: each graded call of a move note',
          responses: { 200: body(apiGradesSchema, 'The grades'), ...limited },
        },
      },
    },
  };
}
