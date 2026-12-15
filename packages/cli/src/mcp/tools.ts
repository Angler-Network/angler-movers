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
  type Pipeline,
  recordedMoves,
  recordedSymbols,
  renderNote,
  terminalMoveNote,
  type WhoKnew,
} from '@angler-movers/core';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { withOlder } from '../older-line.ts';
import { storedNoteLine } from '../stored-note.ts';
import { attributed, evidenceMarkdown, movesMarkdown } from './markdown.ts';
import { guard, ok } from './result.ts';
import { markdown } from './store-context.ts';
import { registerStoreTools } from './store-tools.ts';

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

  registerStoreTools(server, { config, moves: pipeline.store, whoKnew, secrets }, { live: true });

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
