import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { z } from 'zod';
import type { Config } from '../../config/config.ts';

const defaultRoot = fileURLToPath(new URL('../../../fixtures/', import.meta.url));

export function fixturesRoot(config: Config): string {
  return config.fixturesDir ?? defaultRoot;
}

export class FixtureError extends Error {
  override name = 'FixtureError';
}

/** No file was recorded. A file that is corrupt or no longer matches its schema is a plain `FixtureError`. */
export class FixtureMissingError extends FixtureError {}

/** Reads `<root>/<relativePath>` and validates it with the same schema as the live response. */
export async function readFixture<T extends z.ZodType>(
  root: string,
  relativePath: string,
  schema: T,
): Promise<z.infer<T>> {
  let text: string;
  try {
    text = await readFile(`${root}/${relativePath}`, 'utf8');
  } catch {
    throw new FixtureMissingError(`No fixture recorded for ${relativePath}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new FixtureError(`Fixture ${relativePath} is not valid JSON`);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new FixtureError(`Fixture ${relativePath} no longer matches its schema`);
  }
  return parsed.data;
}

/** Lists the fixture files that exist in one directory, without the extension. */
export async function listFixtureIds(root: string, dir: string): Promise<string[]> {
  try {
    const names = await readdir(`${root}/${dir}`);
    return names.filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -'.json'.length));
  } catch {
    return [];
  }
}
