'use server';

import { loadConfig } from '@/src/core.ts';
import { runPreview } from '@/src/follow/follow.ts';
import type { PreviewState } from '@/src/follow/follow-state.ts';

export async function previewWalletAction(
  _previous: PreviewState,
  form: FormData,
): Promise<PreviewState> {
  const address = form.get('address');
  return runPreview(loadConfig(), typeof address === 'string' ? address : '');
}
