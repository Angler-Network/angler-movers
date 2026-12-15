import { existsSync, renameSync } from 'node:fs';
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { isMissingFile } from '../../util/files/fs-error.ts';

/** A scratch directory beside the fixtures, so the final swap is a rename on one file system. */
export function createStaging(root: string): Promise<string> {
  return mkdtemp(`${resolve(root)}.staging-`);
}

const previousOf = (staging: string) => `${staging}.previous`;

/**
 * For an interrupt handler. A signal between the two renames of `swapIn` leaves no fixtures
 * directory and the old set in `previous`: this puts the old set back. It does nothing otherwise.
 */
export function restoreInterrupted(root: string, staging: string): void {
  const target = resolve(root);
  const previous = previousOf(staging);
  if (!existsSync(target) && existsSync(previous)) renameSync(previous, target);
}

/** Writes `json` under `dir`. A path that would leave `dir` is a bug in the caller: it throws. */
export async function writeJson(dir: string, path: string, json: unknown): Promise<void> {
  const file = resolve(dir, path);
  if (relative(resolve(dir), file).startsWith('..')) {
    throw new Error(`Refusing to write outside the fixtures directory: ${path}`);
  }
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(json, null, 2)}\n`);
}

export async function removeFiles(dir: string, paths: readonly string[]): Promise<void> {
  await Promise.all(paths.map((path) => rm(resolve(dir, path), { force: true })));
}

/**
 * Replaces the fixtures directory with the staged one. The old set is renamed away first and
 * deleted only after the new set is in place, so a failure leaves one complete set. A failed
 * delete of the old set is not a failed swap: the new set is live, so it returns the leftover
 * path instead of throwing.
 */
export async function swapIn(root: string, staging: string): Promise<string | undefined> {
  const target = resolve(root);
  const previous = previousOf(staging);
  let hadPrevious = true;
  try {
    await rename(target, previous);
  } catch (error) {
    if (!isMissingFile(error)) throw error;
    hadPrevious = false;
  }
  try {
    await rename(staging, target);
  } catch (error) {
    if (hadPrevious) await rename(previous, target);
    throw error;
  }
  if (!hadPrevious) return undefined;
  try {
    await rm(previous, { recursive: true, force: true });
    return undefined;
  } catch {
    return previous;
  }
}
