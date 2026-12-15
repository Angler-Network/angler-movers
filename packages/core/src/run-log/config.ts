import { z } from 'zod';

/** Env variables of the live steps on the home page and of the "Why did this token move?" form. */
export const runEnvShape = {
  // Seconds between two reads of the agent's live steps on the home page.
  WEB_AGENT_REFRESH_SEC: z.coerce.number().int().min(2).max(300).default(10),
  // "Why did this token move?" on the home page: a visitor starts at most one new note in this many
  // seconds, at most this many notes are written at once, and the page reads the progress this often.
  WEB_ASK_COOLDOWN_SEC: z.coerce.number().int().min(1).max(3_600).default(60),
  WEB_ASK_MAX_RUNNING: z.coerce.number().int().min(1).max(20).default(2),
  WEB_ASK_POLL_SEC: z.coerce.number().int().min(1).max(60).default(2),
};

type RunEnv = z.infer<z.ZodObject<typeof runEnvShape>>;

export function buildRunConfig(env: RunEnv) {
  return {
    /** The steps of the move watcher for the home page: the file, and the finished runs it keeps. */
    run: { file: 'agent-run.json', keep: 5, refreshSec: env.WEB_AGENT_REFRESH_SEC } as const,
    webAsk: {
      cooldownSec: env.WEB_ASK_COOLDOWN_SEC,
      maxRunning: env.WEB_ASK_MAX_RUNNING,
      pollSec: env.WEB_ASK_POLL_SEC,
    },
  } as const;
}
