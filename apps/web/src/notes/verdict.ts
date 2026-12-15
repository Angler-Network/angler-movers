import type { Config, Verdict, VerdictLabel, WhoKnewNote } from '@angler-movers/core';
import type { BadgeTone } from '@/components/ui/badge.tsx';
import { verdictOf } from '../core.ts';

/** The verdict of a note by the rules in the config; undefined where the note holds no trade. */
export const noteVerdict = (note: WhoKnewNote, { whoKnew }: Pick<Config, 'whoKnew'>) =>
  verdictOf(note, { ratio: whoKnew.unusualRatio, minUsd: whoKnew.unusualMinUsd });

/** Buy is teal and sell is red, as everywhere in the view; a flow with nothing to say stays grey. */
export const VERDICT_TONE: Record<VerdictLabel, BadgeTone> = {
  'unusual-buying': 'up',
  'unusual-selling': 'down',
  'nothing-unusual': 'muted',
  'not-enough-data': 'muted',
};

export type { Verdict };
