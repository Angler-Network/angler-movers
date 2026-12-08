'use client';

import { useActionState } from 'react';
import { followWalletAction } from '@/app/actions';
import { Card } from '@/components/card';
import { type FollowState, idle } from '@/src/follow-state';

function Result({ state, attribution }: { state: FollowState; attribution: Attribution }) {
  if (state.status === 'idle') return null;
  if (state.status === 'error') {
    return (
      <p role="alert" className="mt-3 text-[13px] text-app-down">
        {state.message}
      </p>
    );
  }
  const { followed, uncovered, skipped } = state;
  return (
    <div role="status" className="mt-3 space-y-1 text-[13px]">
      <p>
        {followed.length === 0
          ? 'No Coingecko coin found in this wallet.'
          : `Following ${followed.length} ${followed.length === 1 ? 'token' : 'tokens'}: ${followed.map((t) => t.symbol).join(', ')}.`}
      </p>
      {uncovered > 0 && (
        <p className="text-app-muted">
          {uncovered} held {uncovered === 1 ? 'token is' : 'tokens are'} not a Coingecko coin and{' '}
          {uncovered === 1 ? 'is' : 'are'} not followed. Stablecoins are left out.
        </p>
      )}
      {skipped > 0 && (
        <p className="text-app-muted">{skipped} more held tokens were not looked up (limit).</p>
      )}
      <p className="text-[12px] text-app-muted">
        <a href={attribution.url} target="_blank" rel="noopener noreferrer" className="underline">
          {attribution.text}
        </a>
      </p>
    </div>
  );
}

type Attribution = { text: string; url: string };

export function FollowWallet({
  example,
  attribution,
}: {
  example: string | undefined;
  attribution: Attribution;
}) {
  const [state, action, pending] = useActionState(followWalletAction, idle);
  return (
    <Card title="Follow a wallet">
      <p className="mb-3 text-[13px] text-app-muted">
        Paste a Solana wallet address. The detector then also watches the coins it holds. Only the
        address is needed: public holdings are read, nothing is signed.
      </p>
      <form action={action} className="flex gap-2">
        <label className="sr-only" htmlFor="wallet-address">
          Wallet address
        </label>
        <input
          id="wallet-address"
          name="address"
          required
          autoComplete="off"
          spellCheck={false}
          placeholder={example ?? 'Wallet address'}
          className="min-w-0 flex-1 rounded-lg border border-app-hairline-strong bg-app-card px-3 py-2 font-mono text-[13px] focus:border-app-focus focus:outline-none"
        />
        <button
          type="submit"
          disabled={pending}
          className="shrink-0 rounded-lg bg-app-accent px-4 py-2 text-[13px] font-medium text-app-on-accent disabled:opacity-60"
        >
          {pending ? 'Reading…' : 'Follow'}
        </button>
      </form>
      <Result state={state} attribution={attribution} />
    </Card>
  );
}
