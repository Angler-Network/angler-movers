import { ImageResponse } from 'next/og';
import type { Share } from './note-share.ts';
import { IMAGE } from './share.ts';

/** Satori cannot read the CSS variables of the page: these are the dark theme tokens, as RGB. */
const COLOR = {
  panel: 'rgb(7, 11, 17)',
  card: 'rgb(14, 20, 28)',
  ink: 'rgb(238, 242, 248)',
  muted: 'rgb(154, 166, 182)',
  up: 'rgb(38, 166, 154)',
  down: 'rgb(239, 83, 80)',
} as const;

const TONE_COLOR = { up: COLOR.up, down: COLOR.down, muted: COLOR.muted } as const;

/** The flow of the minutes around the news: buys up, sells down, scaled to the larger of the two. */
export interface Bars {
  buy: readonly number[];
  sell: readonly number[];
}

const BAR_AREA_PX = 120;
const MAX_LINE_CHARS = 160;
const TILES_SHOWN = 3;

/** The first sentence of the description, cut where a long one would overflow the picture. */
const firstSentence = (text: string) => {
  const [first = text] = text.split(/(?<=\.) /);
  return first.length > MAX_LINE_CHARS ? `${first.slice(0, MAX_LINE_CHARS - 1)}…` : first;
};

function BarChart({ buy, sell }: Bars) {
  const top = Math.max(1, ...buy, ...sell);
  const height = (usd: number) => Math.max(usd > 0 ? 2 : 0, Math.round((usd / top) * BAR_AREA_PX));
  return (
    <div style={{ display: 'flex', alignItems: 'center', height: BAR_AREA_PX * 2, gap: 2 }}>
      {buy.map((usd, at) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: minutes have no id
          key={at}
          style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 8 }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-end', height: BAR_AREA_PX }}>
            <div style={{ width: 8, height: height(usd), background: COLOR.up }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-start', height: BAR_AREA_PX }}>
            <div style={{ width: 8, height: height(sell[at] ?? 0), background: COLOR.down }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** The 1200 by 630 image of a link to one note. */
export function shareImage(symbol: string, share: Share, bars?: Bars): ImageResponse {
  return new ImageResponse(
    <div
      style={{
        width: IMAGE.width,
        height: IMAGE.height,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: 56,
        background: COLOR.panel,
        color: COLOR.ink,
        fontSize: 30,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 24 }}>
          <div style={{ fontSize: 88, fontWeight: 700 }}>{symbol}</div>
          <div style={{ fontSize: 40, color: TONE_COLOR[share.tone] }}>{share.label}</div>
        </div>
        <div style={{ fontSize: 32, color: COLOR.muted }}>{firstSentence(share.description)}</div>
      </div>
      {bars && <BarChart buy={bars.buy} sell={bars.sell} />}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div style={{ display: 'flex', gap: 48 }}>
          {share.tiles.slice(0, TILES_SHOWN).map((tile) => (
            <div key={tile.label} style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ fontSize: 22, color: COLOR.muted }}>{tile.label}</div>
              <div style={{ fontSize: 44, fontWeight: 700 }}>{tile.value}</div>
            </div>
          ))}
        </div>
        <div style={{ fontSize: 24, color: COLOR.muted }}>
          Angler Movers. Powered by CoinGecko API
        </div>
      </div>
    </div>,
    { width: IMAGE.width, height: IMAGE.height },
  );
}
