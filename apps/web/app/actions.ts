'use server';

import { loadConfig } from '@/src/core';
import { runFollow } from '@/src/follow';
import type { FollowState } from '@/src/follow-state';

export async function followWalletAction(
  _previous: FollowState,
  form: FormData,
): Promise<FollowState> {
  const address = form.get('address');
  return runFollow(loadConfig(), typeof address === 'string' ? address : '');
}
