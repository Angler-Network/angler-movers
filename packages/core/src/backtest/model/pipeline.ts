import {
  type FilterRule,
  type FilterSettings,
  type FilterSpec,
  learnFilter,
  rugSigns,
} from './filter.ts';
import type { FitSettings } from './logistic.ts';
import { type CallModel, type CallSpec, lean, type Scores, scoreRow, trainModel } from './model.ts';
import type { ModelRow } from './row.ts';

/** What the product runs for one call: the regressions and, for the continuation call, the filter on rug and exhaustion signs. */
export type Pipeline = { model: CallModel; filter: FilterRule[] };

/** A row as the pipeline sees it. `blocked`: the filter takes back the call that an up move goes on. */
export type Scored = {
  label: string;
  scores: Scores;
  predicted: string;
  confidence: number;
  blocked: boolean;
};

export type PipelineSettings = {
  filterSpecs: readonly FilterSpec[];
  filter: FilterSettings;
  fit: FitSettings;
};

const CONTINUED = 'continued';

export function fitPipeline(
  rows: readonly ModelRow[],
  call: CallSpec,
  lambda: number,
  settings: PipelineSettings,
): Pipeline {
  const specs = call.name === 'continuation' ? settings.filterSpecs : [];
  return {
    model: trainModel(rows, call, lambda, settings.fit),
    filter: learnFilter(rows, specs, settings.filter),
  };
}

/** What the pipeline says of a move whose outcome is not known yet: the live note reads it, the held-out test adds the label. */
export function scoreFeatures(
  { model, filter }: Pipeline,
  row: Pick<ModelRow, 'features'>,
): Omit<Scored, 'label'> {
  const scores = scoreRow(model, row);
  const leaning = lean(scores);
  return {
    scores,
    ...leaning,
    blocked: leaning.predicted === CONTINUED && row.features.moveUp === 1 && rugSigns(filter, row),
  };
}

export function scorePipeline(pipeline: Pipeline, call: CallSpec, row: ModelRow): Scored {
  return { label: row.classes[call.name], ...scoreFeatures(pipeline, row) };
}

/** The class a note states. For the direction: none when the model is not sure enough or the filter stops the call. */
export function stated(
  scored: Pick<Scored, 'blocked' | 'confidence' | 'predicted'>,
  threshold: number | null,
): string | undefined {
  if (threshold === null || scored.blocked || scored.confidence < threshold) return undefined;
  return scored.predicted;
}
