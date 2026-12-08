import type { ArrivedNews, NewsEntity } from '../sources/angler/index.ts';

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

const PRIMARY = 'primary';

export type EntitySkipKind = 'another asset is primary' | 'only mentioned by Angler';

/** Why Angler's entities rule a tag out: the kind a summary groups by, and the sentence the log keeps. */
export interface EntitySkip {
  kind: EntitySkipKind;
  reason: string;
}

/** Another entity that Angler calls a primary subject and that shares the symbol or the name of the coin. */
function rival(
  entities: readonly NewsEntity[],
  own: readonly NewsEntity[],
  symbol: string,
  name: string,
): NewsEntity | undefined {
  return entities.find(
    (entity) =>
      entity.role === PRIMARY &&
      !own.includes(entity) &&
      (entity.symbol?.toUpperCase() === symbol || plain(entity.name) === plain(name)),
  );
}

/**
 * Why Angler's entities say the news is not about the coin, or undefined when they say it is or say
 * nothing. The coin entity is found by its name as well as its symbol, and it must be a primary
 * subject. A primary entity of another type or another coin that shares the symbol or the name makes
 * the tag ambiguous: "META" is also Meta Platforms. Without entities, or without roles in them (a
 * fixture recorded before roles were kept), the text rule alone decides.
 */
export function entitySkip(
  news: Pick<ArrivedNews, 'entities'>,
  symbol: string,
  name: string | undefined,
): EntitySkip | undefined {
  const { entities } = news;
  if (!entities || name === undefined) return undefined;
  const wanted = symbol.toUpperCase();
  const own = entities.filter(
    (entity) =>
      entity.type === 'coin' &&
      entity.symbol?.toUpperCase() === wanted &&
      plain(entity.name) === plain(name),
  );
  if (own.length === 0 || own.every((entity) => !entity.role)) return undefined;
  const other = rival(entities, own, wanted, name);
  if (other) return { kind: 'another asset is primary', reason: `${symbol} is ${other.name} here` };
  return own.some((entity) => entity.role === PRIMARY)
    ? undefined
    : {
        kind: 'only mentioned by Angler',
        reason: `${name} is only mentioned in the news, Angler does not name it a primary subject`,
      };
}

/** Whether the news has no primary entity besides the coin: the coin is then the one subject Angler names. */
export function soleSubject(
  news: Pick<ArrivedNews, 'entities'>,
  symbol: string,
  name: string | undefined,
): boolean {
  const { entities } = news;
  if (!entities || name === undefined) return false;
  const wanted = symbol.toUpperCase();
  return !entities.some(
    (entity) =>
      entity.role === PRIMARY &&
      !(
        entity.type === 'coin' &&
        entity.symbol?.toUpperCase() === wanted &&
        plain(entity.name) === plain(name)
      ),
  );
}
