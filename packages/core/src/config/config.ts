import type { z } from 'zod';
import { buildAlertsConfig } from '../alerts/config.ts';
import { buildArrivalConfig } from '../arrival/env.ts';
import { buildBacktestConfig } from '../backtest/config.ts';
import { buildDetectorConfig } from '../detect/config.ts';
import { buildEarlyConfig } from '../early-active/config.ts';
import { buildEvidenceConfig } from '../evidence/config.ts';
import { buildSilentConfig } from '../evidence/silent/config.ts';
import { buildGradeConfig } from '../grade/config.ts';
import { buildBacktestModelConfig } from '../grade/model/config.ts';
import { buildLlmConfig } from '../note/llm/config.ts';
import { buildRecorderConfig } from '../recorder/config.ts';
import { buildRunConfig } from '../run-log/config.ts';
import { buildAnglerConfig } from '../sources/angler/config.ts';
import { buildAttributionConfig, buildCoingeckoConfig } from '../sources/coingecko/config.ts';
import { buildSolanaConfig } from '../sources/solana/config.ts';
import { buildStatusConfig } from '../status/config.ts';
import { buildPrenewsConfig } from '../trades-before-news/config.ts';
import { buildWhoKnewConfig } from '../whoknew/config.ts';
import { callFilesOf } from './call-files.ts';
import { buildChannelsConfig } from './channels-config.ts';
import { ConfigError } from './config-error.ts';
import { type Env, envSchema } from './env.ts';
import { REPO_ROOT } from './repo-root.ts';
import { buildHttpConfig, buildRuntimeConfig } from './runtime-config.ts';
import { buildSiteConfig } from './site-config.ts';
import { buildWebConfig } from './web-config.ts';

export { ConfigError };

export type Config = ReturnType<typeof buildConfig>;

function buildConfig(env: Env) {
  const backtest = buildBacktestConfig(env, REPO_ROOT);
  const callFiles = callFilesOf(env, backtest);
  return {
    ...buildRuntimeConfig(env, REPO_ROOT),
    coingecko: buildCoingeckoConfig(env),
    angler: buildAnglerConfig(env),
    arrival: buildArrivalConfig(env),
    evidence: buildEvidenceConfig(env),
    ...buildHttpConfig(env),
    llm: buildLlmConfig(env),
    attribution: buildAttributionConfig(env),
    ...buildWebConfig(env),
    ...buildChannelsConfig(env),
    detector: buildDetectorConfig(env),
    prenews: buildPrenewsConfig(env),
    silent: buildSilentConfig(env),
    whoKnew: buildWhoKnewConfig(env),
    early: buildEarlyConfig(env),
    alerts: buildAlertsConfig(env),
    site: buildSiteConfig(env),
    grade: {
      ...buildGradeConfig(env),
      get model() {
        return callFiles.load().model;
      },
      get results() {
        return callFiles.load().results;
      },
    },
    backtest,
    backtestModel: buildBacktestModelConfig(env),
    ...buildSolanaConfig(env),
    status: buildStatusConfig(env),
    ...buildRunConfig(env),
    recorder: buildRecorderConfig(env),
  } as const;
}

/** Each failing variable with the reason, on one line. A message never holds the value that failed. */
function issueLines(error: z.ZodError): string {
  return error.issues
    .map(
      ({ path, message }) => `${path.join('.') || 'environment'}: ${message.replace(/\s+/g, ' ')}`,
    )
    .join('; ');
}

/** An empty or blank variable counts as unset, so a blanked line in `.env` falls back to the default. */
function withoutBlanks(env: NodeJS.ProcessEnv): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(env)) {
    const trimmed = value?.trim();
    if (trimmed) out[name] = trimmed;
  }
  return out;
}

/**
 * Live mode needs the CoinGecko key; demo mode runs on fixtures with no key. A command that writes a
 * move note (`explain`, `watch`) also needs the language model (`writesNotes`): the Who knew notes,
 * the lists, the follow and the grading use fixed rules and never call one. Where a note is written
 * without it, `createNoteModel` says what is missing.
 */
export function loadConfig(
  env: NodeJS.ProcessEnv = process.env,
  { writesNotes = false }: { writesNotes?: boolean } = {},
): Config {
  const parsed = envSchema.safeParse(withoutBlanks(env));
  if (!parsed.success) {
    throw new ConfigError(`Invalid environment: ${issueLines(parsed.error)}`);
  }
  const config = buildConfig(parsed.data);
  if (!config.demoMode) {
    const missing = [
      ['COINGECKO_API_KEY', config.coingecko.apiKey],
      ...(writesNotes
        ? [
            ['LLM_API_KEY', config.llm.apiKey],
            ['LLM_MODEL', config.llm.model],
          ]
        : []),
    ]
      .filter(([, value]) => !value)
      .map(([name]) => name);
    if (missing.length > 0) {
      throw new ConfigError(`DEMO_MODE=false needs: ${missing.join(', ')}`);
    }
  }
  return config;
}
