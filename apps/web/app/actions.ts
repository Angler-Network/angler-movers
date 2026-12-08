'use server';

import { loadConfig } from '@/src/core';
import { runPreview } from '@/src/follow';
import type { PreviewState } from '@/src/follow-state';

export async function previewWalletAction(
  _previous: PreviewState,
  form: FormData,
): Promise<PreviewState> {
  const address = form.get('address');
  return runPreview(loadConfig(), typeof address === 'string' ? address : '');
}
