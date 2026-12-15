import type { Evidence, PoolSummary, WalletLine } from '@angler-movers/core';
import Link from 'next/link';
import { FigureLink, TransactionLink } from '@/components/note/figures/figure-link.tsx';
import { Badge } from '@/components/ui/badge/badge.tsx';
import { marketTable as M } from '@/components/ui/table/market-table.ts';
import { AddressLine } from '@/components/ui/token/address-line.tsx';
import {
  alsoSharedText,
  formatAddress,
  formatCount,
  formatUsd,
  isBotLike,
  plural,
  signedUsd,
  usdDirection,
} from '@/src/core.ts';
import type { PnlRules } from '@/src/follow/wallet-profile.ts';
import { TONE } from '@/src/lib/format/format.ts';
import { type Buyer, type BuyerRow, rowsByReceiver } from '@/src/who-knew/buyer-rows.ts';

type ById = ReadonlyMap<string, Evidence>;

/** Buyers listed before the rest fold into one line. The note orders them: automated-looking wallets last. */
const BUYERS_SHOWN = 5;

/** The cells of the Angler Trade market table from the `md` width; on a phone a row is a block of labelled figures. */
const CELL = 'whitespace-nowrap md:table-cell md:px-3 md:py-1.5';
const LABEL =
  'before:mr-1.5 before:text-app-faint before:content-[attr(data-label)] md:before:hidden';
const FIGURE = `${CELL} text-label md:text-right md:text-body ${LABEL}`;
const SECOND = `${FIGURE} text-app-muted`;

const value = (byId: ById, id: string | undefined) => (id ? byId.get(id)?.value : undefined);

const Wallet = ({ id, byId }: { id: string; byId: ById }) => (
  <AddressLine id={id} byId={byId} where="the explorer" />
);

const signerCount = ({ buyer, signers }: BuyerRow, byId: ById) =>
  Math.max(signers.length, Number(value(byId, buyer.signers)) || 1);

const hasOtherSigner = ({ buyer, signers }: BuyerRow, byId: ById) =>
  signers.some(
    (signer) => value(byId, signer.wallet) !== value(byId, buyer.receiver ?? buyer.wallet),
  );

/** The signers of a receiver: the one wallet that signed, or "N signers" that opens a list of them with what each credited. */
function Signers({ row, byId }: { row: BuyerRow; byId: ById }) {
  const count = signerCount(row, byId);
  if (count === 1) {
    return hasOtherSigner(row, byId) ? (
      <Wallet id={row.buyer.wallet} byId={byId} />
    ) : (
      <span className="text-app-faint">same</span>
    );
  }
  return (
    <details>
      <summary className="inline-flex min-h-11 cursor-pointer items-center md:min-h-0">
        {count} signers
      </summary>
      <ul className="space-y-0.5">
        {row.signers.map((signer) => (
          <li key={signer.wallet} className="flex items-center gap-2">
            <Wallet id={signer.wallet} byId={byId} />
            <FigureLink id={signer.usd} byId={byId} />
          </li>
        ))}
      </ul>
      {row.signers.length < count && (
        <p className="text-label text-app-muted">
          The largest of {count} signers; the note keeps the others as one buyer.
        </p>
      )}
    </details>
  );
}

/** What the page can say of every wallet it lists: CoinGecko's line kept in the data folder, and the rules that read it. */
export interface WalletLines {
  lines: ReadonlyMap<string, WalletLine>;
  rules: PnlRules;
}

const BOT_TITLE =
  "CoinGecko's profit and loss line for the whole wallet reads like a router or a bot: mostly stablecoin, or far above what the wallet bought before this news. A hint, not a finding.";

/** The tag the note gives a wallet whose signer's trades read as automated, with the reason as the note states it. */
function Tag({ buyer, byId }: { buyer: Buyer; byId: ById }) {
  const reason = value(byId, buyer.signs);
  if (typeof reason !== 'string') return null;
  const trades = value(byId, buyer.trades);
  const title = `${reason}${typeof trades === 'number' ? `, in ${formatCount(trades)} ${plural(trades, 'trade')} of its signer in the window` : ''}`;
  return (
    <Badge tone="warn" title={title} className="ml-1 align-middle">
      Automated-looking
    </Badge>
  );
}

/** Bought minus sold, from the two stored figures; both are in the title. */
function Difference({ buyer, byId }: { buyer: Buyer; byId: ById }) {
  const bought = value(byId, buyer.usd);
  const sold = value(byId, buyer.soldUsd);
  if (typeof bought !== 'number' || typeof sold !== 'number' || sold === 0) {
    return (
      <span className={M.missing}>
        —<span className="sr-only">no sale, so no net</span>
      </span>
    );
  }
  const net = bought - sold;
  return (
    <span
      className={TONE[usdDirection(net)]}
      title={`Bought ${formatUsd(bought)} minus sold ${formatUsd(sold)}`}
    >
      {signedUsd(net)}
    </span>
  );
}

function Row({
  row,
  byId,
  signers,
  wallets,
  shared,
}: {
  row: BuyerRow;
  byId: ById;
  signers: boolean;
  wallets: WalletLines | undefined;
  shared: ReadonlyMap<string, number> | undefined;
}) {
  const { buyer } = row;
  const tx = String(value(byId, buyer.tx));
  const others = shared?.get(tx);
  const receiver = buyer.receiver ?? buyer.wallet;
  const bought = value(byId, buyer.usd);
  const bot =
    wallets !== undefined &&
    typeof bought === 'number' &&
    isBotLike(wallets.lines.get(String(value(byId, receiver))), bought, wallets.rules);
  const soldNothing = value(byId, buyer.soldUsd) === 0;
  const several = signerCount(row, byId) > 1;
  return (
    <tr className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 py-2 md:accent-row md:table-row md:h-12 md:py-0">
      <td className={`${CELL} basis-full max-md:whitespace-normal`}>
        <Wallet id={receiver} byId={byId} />
        <Tag buyer={buyer} byId={byId} />
        {bot && (
          <Badge tone="warn" title={BOT_TITLE} className="ml-1 align-middle">
            Likely bot
          </Badge>
        )}
        {(several || hasOtherSigner(row, byId)) && (
          <span className="block text-label text-app-muted md:hidden">
            {several ? (
              <Signers row={row} byId={byId} />
            ) : (
              <>signed by {formatAddress(String(value(byId, buyer.wallet)))}</>
            )}
          </span>
        )}
      </td>
      {signers && (
        <td className={`${CELL} hidden md:table-cell`}>
          <Signers row={row} byId={byId} />
        </td>
      )}
      <td className={FIGURE} data-label="Bought">
        <FigureLink id={buyer.usd} byId={byId} />
      </td>
      <td className={SECOND} data-label="Sold">
        {soldNothing ? 'none' : <FigureLink id={buyer.soldUsd} byId={byId} />}
      </td>
      <td className={`${SECOND}${soldNothing ? ' max-md:hidden' : ''}`} data-label="Net">
        <Difference buyer={buyer} byId={byId} />
      </td>
      <td
        className={`${CELL} text-label text-app-muted md:text-body ${LABEL}`}
        data-label="Largest transaction"
      >
        <TransactionLink id={buyer.tx} byId={byId} />
        {others !== undefined && (
          <Link
            href={`/who-knew/tx/${tx}`}
            className="block whitespace-normal text-label text-app-warn underline"
          >
            {alsoSharedText(others)}
          </Link>
        )}
        {buyer.txUsd && (
          // Under the link, not beside it: with a signer column the row is wider than the card.
          <span className="hidden text-label md:block">
            <FigureLink id={buyer.txUsd} byId={byId} />
          </span>
        )}
      </td>
    </tr>
  );
}

function Head({ signers }: { signers: boolean }) {
  return (
    <thead
      className={`sr-only md:not-sr-only md:table-header-group md:sticky md:top-0 md:z-10 md:bg-app-card`}
    >
      <tr className="md:table-row">
        <th scope="col" className={M.thLeft}>
          Receiver
        </th>
        {signers && (
          <th scope="col" className={M.thLeft}>
            Signer
          </th>
        )}
        <th scope="col" className={M.th}>
          Bought
        </th>
        <th scope="col" className={M.th}>
          Sold
        </th>
        <th scope="col" className={M.th} title="Bought minus sold">
          Net
        </th>
        <th scope="col" className={M.thLeft}>
          Largest transaction
        </th>
      </tr>
    </thead>
  );
}

/**
 * The buyers before publication of one pool: one row for each receiver, the automated-looking
 * wallets last and tagged, as the note orders them. The smaller ones fold.
 */
export function BuyersTable({
  buyers,
  byId,
  wallets,
  shared,
}: {
  buyers: PoolSummary['buyers'];
  byId: ById;
  wallets?: WalletLines;
  /** Transactions of this note that are also the largest purchase before other headlines, with how many. */
  shared?: ReadonlyMap<string, number>;
}) {
  const rows = rowsByReceiver(buyers, byId);
  if (rows.length === 0) return null;
  const signers = rows.some((row) => signerCount(row, byId) > 1 || hasOtherSigner(row, byId));
  const table = (list: BuyerRow[], head: boolean) => (
    <table className="block w-full text-left text-body md:table md:text-[12px] md:tabular-nums">
      {head && <Head signers={signers} />}
      <tbody className="block divide-y divide-app-hairline md:table-row-group">
        {list.map((row) => (
          <Row
            key={row.buyer.receiver ?? row.buyer.wallet}
            row={row}
            byId={byId}
            signers={signers}
            wallets={wallets}
            shared={shared}
          />
        ))}
      </tbody>
    </table>
  );
  const folded = rows.slice(BUYERS_SHOWN);
  return (
    <div>
      {table(rows.slice(0, BUYERS_SHOWN), true)}
      {folded.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-body text-app-muted">
            {folded.length} more {plural(folded.length, 'buyer')}
          </summary>
          {table(folded, false)}
        </details>
      )}
    </div>
  );
}
