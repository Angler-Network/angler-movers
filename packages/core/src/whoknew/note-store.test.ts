import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../config/config.ts';
import { createWhoKnewStore } from './note-store.ts';
import { createWhoKnew } from './service.ts';

let dir: string | undefined;
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
});

describe('the Who knew store', () => {
  it('lists notes without their raw trades, which a read by id keeps', async () => {
    const [recorded] = await createWhoKnew(loadConfig({ DEMO_MODE: 'true' })).list();
    if (!recorded) throw new Error('no recorded note');
    expect(recorded.trades?.length).toBeGreaterThan(0);
    dir = await mkdtemp(join(tmpdir(), 'movers-whoknew-store-'));
    const store = createWhoKnewStore(
      loadConfig({ DEMO_MODE: 'true', MOVERS_DATA_DIR: dir }),
      () => {},
    );
    await store.save(recorded);
    const [listed] = await store.list();
    // The trades are most of a note's size: a list that read every note with them ran out of memory.
    expect(listed?.id).toBe(recorded.id);
    expect(listed?.trades).toBeUndefined();
    expect(listed?.summary).toEqual(recorded.summary);
    expect((await store.get(recorded.id))?.trades).toEqual(recorded.trades);
  });
});
