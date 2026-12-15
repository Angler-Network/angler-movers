import type { Config, WhoKnewNote } from '@angler-movers/core';
import { ImageResponse } from 'next/og';
import type { Share } from '../../../src/notes/share/note-share.ts';
import { IMAGE, SITE_NAME } from '../../../src/notes/share/share.ts';
import { flowChartData, noChartText } from '../../../src/who-knew/flow-chart-data.ts';
import { ShareChart } from './share-chart.tsx';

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

const MAX_LINE_CHARS = 160;
const TILES_SHOWN = 3;

/** The first sentence of the description, cut where a long one would overflow the picture. */
const firstSentence = (text: string) => {
  const [first = text] = text.split(/(?<=\.) /);
  return first.length > MAX_LINE_CHARS ? `${first.slice(0, MAX_LINE_CHARS - 1)}…` : first;
};

/** The 1200 by 630 image of a link to one note. */
export function shareImage(symbol: string, share: Share): ImageResponse {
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

const PAD_PX = 48;
const AVATAR_PX = 64;
const CHART_HEIGHT_PX = 260;
const CHART_WIDTH_PX = IMAGE.width - 2 * PAD_PX;
const ATTRIBUTION = 'Powered by CoinGecko API';

/** The token picture as a data address, so the image does not depend on a second fetch inside the renderer; undefined when it cannot be read. */
async function pictureOf(url: string | undefined, timeoutMs: number): Promise<string | undefined> {
  if (!url) return undefined;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    const type = response.headers.get('content-type') ?? '';
    if (!response.ok || !type.startsWith('image/')) return undefined;
    return `data:${type};base64,${Buffer.from(await response.arrayBuffer()).toString('base64')}`;
  } catch {
    return undefined;
  }
}

/**
 * The 1200 by 630 image of a link to a Who knew note: the token, the verdict and the time of the
 * news; the flow chart of the note, drawn from its stored series; four figures; the source line.
 * A note that stores no chart shows one line where the chart would be.
 */
export async function whoKnewImage(
  note: WhoKnewNote,
  share: Share,
  config: Pick<Config, 'httpTimeoutMs' | 'noteBaseUrl'>,
): Promise<ImageResponse> {
  const [picture, data] = [
    await pictureOf(note.token.image, config.httpTimeoutMs),
    note.chart && flowChartData(note.chart, Date.parse(note.news.publishedAt)),
  ];
  const site = config.noteBaseUrl ? new URL(config.noteBaseUrl).host : SITE_NAME;
  return new ImageResponse(
    <div
      style={{
        width: IMAGE.width,
        height: IMAGE.height,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: PAD_PX,
        background: COLOR.panel,
        color: COLOR.ink,
        fontSize: 30,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          {picture ? (
            // biome-ignore lint/performance/noImgElement: satori draws a plain img element
            <img
              src={picture}
              width={AVATAR_PX}
              height={AVATAR_PX}
              alt=""
              style={{ borderRadius: AVATAR_PX }}
            />
          ) : null}
          <div style={{ fontSize: 56, fontWeight: 700 }}>{note.token.symbol}</div>
          <div
            style={{
              display: 'flex',
              fontSize: 28,
              color: TONE_COLOR[share.tone],
              border: `2px solid ${TONE_COLOR[share.tone]}`,
              borderRadius: 999,
              padding: '4px 20px',
            }}
          >
            {share.label}
          </div>
        </div>
        <div style={{ fontSize: 26, color: COLOR.muted }}>{share.published}</div>
      </div>
      <div
        style={{
          display: 'flex',
          height: CHART_HEIGHT_PX,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {data ? (
          <ShareChart data={data} width={CHART_WIDTH_PX} height={CHART_HEIGHT_PX} colors={COLOR} />
        ) : (
          <div style={{ fontSize: 28, color: COLOR.muted }}>{noChartText(note)}</div>
        )}
      </div>
      <div style={{ display: 'flex', gap: 56 }}>
        {share.tiles.map((tile) => (
          <div key={tile.label} style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: 22, color: COLOR.muted }}>{tile.label}</div>
            <div
              style={{
                fontSize: 44,
                fontWeight: 700,
                color: tile.tone ? TONE_COLOR[tile.tone] : COLOR.ink,
              }}
            >
              {tile.value}
            </div>
          </div>
        ))}
      </div>
      <div style={{ fontSize: 22, color: COLOR.muted }}>{`${site} · ${ATTRIBUTION}`}</div>
    </div>,
    { width: IMAGE.width, height: IMAGE.height },
  );
}
