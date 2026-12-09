'use client';

import { useActionState } from 'react';
import { previewWalletAction } from '@/app/actions';
import { AttributionLine } from '@/components/attribution-line';
import { Card } from '@/components/card';
import { idle, type PreviewState } from '@/src/follow-state';

function Result({
  state,
  attribution,
}: {
  state: PreviewState;
  attribution: Attribution | undefined;
}) {
  if (state.status === 'idle') return null;
  if (state.status === 'error') {
    return (
      <p role="alert" className="mt-3 text-small text-app-down">
        {state.message}
      </p>
    );
  }
  const { tokens, headline, uncoveredText, notLookedText } = state;
  return (
    <div role="status" className="mt-3 space-y-1 text-small">
      <p>{headline}</p>
      {uncoveredText && <p className="text-app-muted">{uncoveredText}</p>}
      {notLookedText && <p className="text-app-muted">{notLookedText}</p>}
      {tokens.length > 0 && (
        <p className="text-app-muted">
          Nothing is stored. To follow them, run <code>movers follow &lt;address&gt;</code>.
        </p>
      )}
      {attribution && (
        <AttributionLine text={attribution.text} url={attribution.url} className="" />
      )}
    </div>
  );
}

type Attribution = { text: string; url: string };

export function FollowWallet({
  example,
  attribution,
}: {
  example: string | undefined;
  /** Absent when the page foot already carries the CoinGecko line. */
  attribution: Attribution | undefined;
}) {
  const [state, action, pending] = useActionState(previewWalletAction, idle);
  return (
    <Card>
      <p className="mb-3 text-small text-app-muted">
        Paste a Solana wallet address to see the coins the detector would watch for it. Only the
        address is needed: public holdings are read, nothing is signed and nothing is stored.
      </p>
      <form action={action} className="flex gap-2">
        <label className="sr-only" htmlFor="wallet-address">
          Wallet address
        </label>
        <input
          id="wallet-address"
          name="address"
          autoComplete="off"
          spellCheck={false}
          placeholder={example ?? 'Wallet address'}
          className="min-w-0 flex-1 rounded-lg border border-app-hairline-strong bg-app-card px-3 py-2 font-mono text-small focus:border-app-focus focus:outline-none"
        />
        <button
          type="submit"
          disabled={pending}
          className="shrink-0 rounded-lg bg-app-accent px-4 py-2 text-small font-medium text-app-on-accent disabled:opacity-60"
        >
          {pending ? 'Reading…' : 'Preview'}
        </button>
      </form>
      <Result state={state} attribution={attribution} />
    </Card>
  );
}
