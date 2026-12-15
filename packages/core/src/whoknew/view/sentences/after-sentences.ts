import { plural } from '../../../note/index.ts';
import { type Ids, present, say, type Tagged } from '../sentence.ts';
import type { Chosen } from './draft-types.ts';

/** The sentences about the price after of one pool: its measure and horizon, or why there is none. */
export function afterSentences(
  pool: string,
  { candles, complete, read }: Chosen['after'],
  ids: Ids,
): Tagged[] {
  const key = (name: string) => `${pool}.after.${name}`;
  const horizon = complete
    ? `The horizon of the price after publication is [[${key('horizon')}]], and it had passed when the data was read.`
    : `The horizon of the price after publication is [[${key('horizon')}]]. It had not passed when the data was read, so the price after covers only part of it.`;
  const measured = say(
    ids,
    `After publication the pool price went from [[${key('open')}]] to [[${key('close')}]] over [[${key('range')}]], measured on [[${key('candles')}]] ${plural(candles, 'candle')}, a change of [[${key('change')}]]. In that time it ranged from [[${key('low')}]] to [[${key('high')}]].`,
    { brief: true },
  );
  const noPrice = say(
    ids,
    read
      ? `The data has no whole candle after publication for the pool [[${pool}.address]] within the horizon, so it shows no price change after it.`
      : `The candles of the pool [[${pool}.address]] could not be read, so the note shows no price change after publication.`,
    { brief: true },
  );
  // The horizon is the first thing a short post drops: the range of the candles already says what the price covers.
  const horizonNote = say(ids, horizon, { cite: [key('complete')] });
  return present([measured ?? noPrice, horizonNote]).map((tagged) => ({ ...tagged, after: pool }));
}
