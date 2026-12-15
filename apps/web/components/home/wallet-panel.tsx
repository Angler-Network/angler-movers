'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { previewWalletAction } from '@/app/actions.ts';
import { AttributionLine } from '@/components/note/sources/attribution-line.tsx';
import { Card } from '@/components/ui/card.tsx';
import { TokenAvatar } from '@/components/ui/token/token-avatar.tsx';
import { idle, type PreviewState } from '@/src/follow/follow-state.ts';
import {
  clearFollowed,
  readFollowed,
  saveFollowed,
  watchFollowed,
} from '@/src/follow/followed-store.ts';
import { connectWallet } from '@/src/follow/wallet-connect.ts';
import type { Attribution } from '@/src/notes/view/attribution.ts';

const READ_HINT = 'Reading the wallet takes about 5 s.';

function Chips({ tokens }: { tokens: { symbol: string; name: string; mint: string }[] }) {
  return (
    <ul className="mt-3 flex flex-wrap gap-2">
      {tokens.map((token) => (
        <li
          key={token.mint}
          title={token.name}
          className="inline-flex items-center gap-2 rounded-control border border-app-hairline-strong py-1 pl-1 pr-3 text-body"
        >
          <TokenAvatar symbol={token.symbol} />
          {token.symbol}
        </li>
      ))}
    </ul>
  );
}

function Result({
  state,
  pending,
  attribution,
}: {
  state: PreviewState;
  pending: boolean;
  attribution: Attribution;
}) {
  if (pending) {
    return (
      <div role="status" className="mt-3">
        <p className="text-body text-app-muted">{READ_HINT}</p>
        <ul aria-hidden className="mt-3 flex gap-2">
          {[0, 1, 2, 3].map((at) => (
            <li key={at} className="h-9 w-20 animate-pulse rounded-control bg-app-chip" />
          ))}
        </ul>
      </div>
    );
  }
  if (state.status === 'idle') return null;
  if (state.status === 'error') {
    return (
      <p role="alert" className="mt-3 text-body text-app-danger">
        {state.message}
      </p>
    );
  }
  const { tokens, headline, uncoveredText, notLookedText } = state;
  return (
    <div role="status" className="mt-1 space-y-1 text-body">
      <p className="mt-3">{headline}</p>
      {tokens.length > 0 && <Chips tokens={tokens} />}
      {uncoveredText && <p className="text-app-muted">{uncoveredText}</p>}
      {notLookedText && <p className="text-app-muted">{notLookedText}</p>}
      {tokens.length > 0 && (
        <p className="text-app-muted">
          Your browser keeps this list, nothing else does. The moves below show these tokens first.
        </p>
      )}
      {tokens.length > 0 && (
        <AttributionLine text={attribution.text} url={attribution.url} className="" />
      )}
    </div>
  );
}

/**
 * Your tokens: paste a wallet address or connect a wallet (read only, nothing is signed), see the
 * coins the detector would watch for it, and keep the list in this browser. The address stays in the
 * field after a preview.
 */
export function WalletPanel({
  example,
  attribution,
}: {
  example: string | undefined;
  /** The prices of the coins come from CoinGecko: the line sits under them. */
  attribution: Attribution;
}) {
  const [state, action, pending] = useActionState(
    async (previous: PreviewState, form: FormData): Promise<PreviewState> => {
      const next = await previewWalletAction(previous, form);
      // The list is kept when a preview finishes, with the address it was read for.
      if (next.status === 'done' && next.tokens.length > 0) {
        saveFollowed({
          wallet: String(form.get('address') ?? '').trim(),
          mints: next.tokens.map((token) => token.mint),
        });
      }
      return next;
    },
    idle,
  );
  const [address, setAddress] = useState('');
  const [notice, setNotice] = useState<string>();
  const [kept, setKept] = useState(false);
  const [submitNext, setSubmitNext] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    setAddress(readFollowed()?.wallet ?? '');
    const update = () => setKept(readFollowed() !== undefined);
    update();
    return watchFollowed(update);
  }, []);
  useEffect(() => {
    if (!submitNext) return;
    setSubmitNext(false);
    form.current?.requestSubmit();
  }, [submitNext]);
  async function connect() {
    setNotice(undefined);
    const result = await connectWallet();
    if ('error' in result) return setNotice(result.error);
    setAddress(result.address);
    // The form posts what the field holds, so it is sent after the field shows the address.
    setSubmitNext(true);
  }

  return (
    <Card title="Your tokens">
      <p className="mb-3 text-body text-app-muted">
        Connect a wallet or paste an address to see the coins the detector would watch for it. Only
        the address is read: public holdings, nothing is signed. The list stays in this browser.
      </p>
      <form ref={form} action={action} className="flex flex-wrap gap-2">
        <label className="sr-only" htmlFor="wallet-address">
          Wallet address
        </label>
        <input
          id="wallet-address"
          name="address"
          autoComplete="off"
          spellCheck={false}
          value={address}
          onChange={(event) => setAddress(event.target.value)}
          placeholder={example ?? 'Wallet address'}
          className="min-w-0 flex-1 basis-60 rounded-inset border border-app-field-border bg-app-field px-3 py-2 font-mono text-body focus:border-app-focus focus:outline-none"
        />
        <button
          type="submit"
          disabled={pending}
          className="min-h-11 shrink-0 rounded-control bg-app-accent px-4 py-2 text-body font-medium text-app-on-accent disabled:opacity-60"
        >
          {pending ? 'Reading…' : 'Preview'}
        </button>
        <button
          type="button"
          onClick={connect}
          disabled={pending}
          className="min-h-11 shrink-0 rounded-control border border-app-hairline-strong px-4 py-2 text-body font-medium disabled:opacity-60"
        >
          Connect wallet
        </button>
        {kept && (
          <button
            type="button"
            onClick={() => {
              clearFollowed();
              setAddress('');
            }}
            className="min-h-11 shrink-0 px-2 text-body text-app-muted underline"
          >
            Forget
          </button>
        )}
      </form>
      {notice && (
        <p role="alert" className="mt-3 text-body text-app-danger">
          {notice}
        </p>
      )}
      <Result state={state} pending={pending} attribution={attribution} />
    </Card>
  );
}
