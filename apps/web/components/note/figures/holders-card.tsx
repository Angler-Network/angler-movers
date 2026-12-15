import type { Evidence, HolderType, HolderView } from '@angler-movers/core';
import { FigureLink } from '@/components/note/figures/figure-link.tsx';
import { AttributionLine } from '@/components/note/sources/attribution-line.tsx';
import { Card } from '@/components/ui/card.tsx';
import { ExternalAnchor } from '@/components/ui/external-link.tsx';
import { marketTable as M } from '@/components/ui/table/market-table.ts';
import { AddressLine } from '@/components/ui/token/address-line.tsx';
import { formatTime, WALLET_SHARE_WORDS } from '@/src/core.ts';
import type { Attribution } from '@/src/notes/view/attribution.ts';

type ById = ReadonlyMap<string, Evidence>;

const TYPE_NAMES: Record<Exclude<HolderType, 'unknown'>, string> = {
  pool: 'Pool',
  program: 'Program account',
  burn: 'Burn address',
  wallet: 'Wallet',
};

const typeName = (item: Evidence | undefined): string =>
  TYPE_NAMES[String(item?.value) as keyof typeof TYPE_NAMES] ?? 'Unknown';

/** The type of a holder, linked to the read it comes from: the explorer page of the account, or the pool page. */
function TypeText({ item }: { item: Evidence | undefined }) {
  if (!item) return <span className={M.missing}>Unknown</span>;
  return (
    <ExternalAnchor
      href={item.source.url}
      title={item.label}
      data-figure={item.id}
      className="text-app-muted hover:underline focus-visible:underline"
    >
      {typeName(item)}
    </ExternalAnchor>
  );
}

/** The two shares in one line: the top holders, and the wallets among them. */
function Summary({ view, byId }: { view: HolderView; byId: ById }) {
  const count = view.rows.length;
  return (
    <p className="text-body tabular-nums">
      Top {count} holders: <FigureLink id={view.top?.id} byId={byId} /> of supply
      {view.walletShare ? (
        <>
          {' '}
          · <FigureLink id={view.walletShare.id} byId={byId} /> {WALLET_SHARE_WORDS}
        </>
      ) : (
        '. The accounts could not be read, so no share without pools is stated.'
      )}
    </p>
  );
}

/**
 * The largest holders CoinGecko lists for the token, each with the type of the account at its
 * address, and their share of the supply with and without the pools, program accounts and burn
 * addresses among them. Every figure links the read it comes from.
 */
export function HoldersCard({
  view,
  byId,
  attribution,
}: {
  view: HolderView;
  byId: ById;
  attribution: Attribution;
}) {
  const read = view.rows.find((row) => row.type?.source.provider === 'solana')?.type?.source;
  return (
    <Card title="Top holders">
      <Summary view={view} byId={byId} />
      <table className={`${M.table} mt-2`}>
        <thead>
          <tr>
            <th scope="col" className={`${M.thLeft} pl-0`}>
              Holder
            </th>
            <th scope="col" className={`${M.thLeft} hidden sm:table-cell`}>
              Type
            </th>
            <th scope="col" className={`${M.th} pr-0`}>
              Share of supply
            </th>
          </tr>
        </thead>
        <tbody>
          {view.rows.map((row) => (
            <tr key={row.rank} className="border-t border-app-hairline">
              <td className="py-1 pr-2 text-left">
                <span className="inline-flex items-center gap-1">
                  <span className="w-5 text-app-faint">{row.rank}</span>
                  <AddressLine id={row.address.id} byId={byId} where="the explorer" />
                </span>
                <span className="block pl-6 text-label sm:hidden">
                  <TypeText item={row.type} />
                </span>
              </td>
              <td className="hidden px-3 py-1 text-left sm:table-cell">
                <TypeText item={row.type} />
              </td>
              <td className="py-1 pl-2 text-right">
                <FigureLink id={row.share?.id} byId={byId} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-label text-app-muted">
        The type comes from the pools CoinGecko lists for this token and from the account at each
        address, read on Solana: a pool is one CoinGecko lists; a program account is owned by a
        program, such as a pool vault or a token account; a burn address has no private key and no
        account. Every other address is a wallet: exchange wallets and multisig vaults are wallets
        too, as the account data does not tell them apart.
        {view.top && <> The list was read at {formatTime(view.top.source.fetchedAt)}.</>}
        {read && <> The accounts were read at {formatTime(read.fetchedAt)}.</>}
      </p>
      <AttributionLine text={attribution.text} url={attribution.url} className="mt-2" />
    </Card>
  );
}
