import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { Config } from '../../config/config.ts';
import { writeFileAtomic } from '../../util/files/atomic-file.ts';
import { MS_PER_HOUR, MS_PER_SEC } from '../../util/time.ts';

const answerSchema = z.object({
  /** What the agent knows about why the token has no note, from what CoinGecko and the Angler feed held. */
  text: z.string(),
  identity: z.object({ symbol: z.string(), name: z.string() }).optional(),
});
export type TokenAnswer = z.infer<typeof answerSchema>;

const fileSchema = z.object({
  /** One answer per mint, with the time it was read. */
  answers: z.record(z.string(), z.object({ at: z.number(), answer: answerSchema })).default({}),
  /** The times of the live reads of the last hour, for every mint together. */
  reads: z.array(z.number()).default([]),
});

export const NOT_READ_YET =
  'Not read yet: the agent has made all the reads it allows itself for this hour. Try again later.';

async function load(path: string): Promise<z.infer<typeof fileSchema>> {
  try {
    return fileSchema.parse(JSON.parse(await readFile(path, 'utf8')));
  } catch {
    return fileSchema.parse({});
  }
}

/**
 * The answer for a token with no note, read live at most `tokenReadsPerHour` times an hour for all
 * mints together, and kept `tokenAnswerTtlSec` per mint: a page that anyone can open with any mint
 * cannot spend the keys. A read that fails is not kept and says so; past the limit the answer says
 * it was not read yet. `read` makes the live reads.
 */
export async function boundedAnswer(
  config: Config,
  mint: string,
  read: () => Promise<TokenAnswer>,
  now: Date = new Date(),
): Promise<TokenAnswer> {
  const { tokenAnswerTtlSec, tokenReadsPerHour, tokenAnswersFile } = config.whoKnew;
  const path = join(config.dataDir, tokenAnswersFile);
  const nowMs = now.getTime();
  const file = await load(path);
  const kept = file.answers[mint];
  if (kept && nowMs - kept.at < tokenAnswerTtlSec * MS_PER_SEC) return kept.answer;
  const reads = file.reads.filter((at) => nowMs - at < MS_PER_HOUR);
  if (reads.length >= tokenReadsPerHour) return { text: NOT_READ_YET };

  let answer: TokenAnswer;
  try {
    answer = await read();
  } catch {
    await writeFileAtomic(path, JSON.stringify({ ...file, reads: [...reads, nowMs] }));
    return {
      text: 'The Angler feed could not be checked just now, so the news for this token is not known.',
    };
  }
  const answers = Object.fromEntries(
    Object.entries({ ...file.answers, [mint]: { at: nowMs, answer } }).filter(
      ([, entry]) => nowMs - entry.at < tokenAnswerTtlSec * MS_PER_SEC,
    ),
  );
  await writeFileAtomic(path, JSON.stringify({ answers, reads: [...reads, nowMs] }));
  return answer;
}
