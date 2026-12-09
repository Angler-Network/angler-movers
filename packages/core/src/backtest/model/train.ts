import type { CallSpec } from './model.ts';
import {
  fitPipeline,
  type Pipeline,
  type PipelineSettings,
  type Scored,
  scorePipeline,
} from './pipeline.ts';
import {
  type CallReport,
  type DirectionReport,
  evaluateAnswers,
  evaluateDirection,
  majorityClass,
  type ReportSettings,
} from './report.ts';
import type { ModelRow } from './row.ts';
import { forwardFolds, splitByTime } from './split.ts';
import { chooseThreshold, type ThresholdSettings } from './threshold.ts';

export type TrainSettings = PipelineSettings &
  ThresholdSettings &
  ReportSettings & {
    lambdas: readonly number[];
    folds: number;
    trainShare: number;
    /** The label horizon: a train row this close to the cut is dropped. */
    embargoMs: number;
  };

export type TrainedCall<R> = {
  pipeline: Pipeline;
  lambda: number;
  /** Measured on the held-out rows, once. Nothing about the train rows is reported as a rate. */
  report: R;
};

export type Trained = {
  train: { rows: number; from: string; to: string; embargoed: number };
  test: { rows: number; from: string; to: string };
  size: TrainedCall<CallReport>;
  risk: TrainedCall<CallReport>;
  continuation: TrainedCall<DirectionReport> & {
    threshold: number | null;
    /** False when no confidence in the train rows reached the target precision. */
    reachedTarget: boolean;
  };
};

const PROBABILITY_FLOOR = 1e-9;

/** Mean log loss of the heads: a proper score, so it picks the penalty without looking at a hit rate. */
function logLoss(scored: readonly Scored[]): number {
  const clip = (p: number) => Math.min(1 - PROBABILITY_FLOOR, Math.max(PROBABILITY_FLOOR, p));
  let total = 0;
  let terms = 0;
  for (const s of scored) {
    for (const [cls, p] of Object.entries(s.scores)) {
      total -= Math.log(cls === s.label ? clip(p) : 1 - clip(p));
      terms++;
    }
  }
  return total / terms;
}

function outOfFold(
  train: readonly ModelRow[],
  call: CallSpec,
  lambda: number,
  settings: TrainSettings,
): Scored[] {
  return forwardFolds(train, settings.folds, settings.embargoMs).flatMap(({ fit, test }) => {
    const pipeline = fitPipeline(fit, call, lambda, settings);
    return test.map((row) => scorePipeline(pipeline, call, row));
  });
}

/** The penalty is chosen by out-of-fold log loss on the earlier rows; the model is then fitted on all of them. */
function fitCall(train: readonly ModelRow[], call: CallSpec, settings: TrainSettings) {
  const tried = settings.lambdas.map((lambda) => {
    const folded = outOfFold(train, call, lambda, settings);
    return { lambda, folded, loss: logLoss(folded) };
  });
  const chosen = tried.reduce((a, b) => (b.loss < a.loss ? b : a));
  return {
    lambda: chosen.lambda,
    folded: chosen.folded,
    pipeline: fitPipeline(train, call, chosen.lambda, settings),
  };
}

export type CallSpecs = Record<'size' | 'risk' | 'continuation', CallSpec>;

/**
 * The whole procedure, for the three calls on one split. Everything is chosen on the earlier rows:
 * the penalty by forward-chaining folds, the confidence threshold of the direction on the
 * out-of-fold calls, the filter cuts on the train rows. The later rows are scored once at the end.
 */
export function trainAndEvaluate(
  rows: readonly ModelRow[],
  specs: CallSpecs,
  settings: TrainSettings,
): Trained {
  const { train, test, embargoed } = splitByTime(rows, settings.trainShare, settings.embargoMs);
  if (train.length === 0 || test.length === 0) throw new Error('Too few rows to split by time.');
  const span = (list: readonly ModelRow[]) => ({
    from: list[0]?.at ?? '',
    to: list[list.length - 1]?.at ?? '',
  });
  const majority = (call: CallSpec) => majorityClass(train.map((r) => r.classes[call.name]));
  const scoreTest = (fit: { pipeline: Pipeline }, call: CallSpec) =>
    test.map((row) => scorePipeline(fit.pipeline, call, row));

  const answer = (call: CallSpec): TrainedCall<CallReport> => {
    const fit = fitCall(train, call, settings);
    return {
      pipeline: fit.pipeline,
      lambda: fit.lambda,
      report: evaluateAnswers(scoreTest(fit, call), call.classes.length, majority(call), settings),
    };
  };

  const direction = fitCall(train, specs.continuation, settings);
  const { threshold, reachedTarget } = chooseThreshold(direction.folded, settings);

  return {
    train: { rows: train.length, ...span(train), embargoed },
    test: { rows: test.length, ...span(test) },
    size: answer(specs.size),
    risk: answer(specs.risk),
    continuation: {
      pipeline: direction.pipeline,
      lambda: direction.lambda,
      threshold,
      reachedTarget,
      report: evaluateDirection(
        scoreTest(direction, specs.continuation),
        threshold,
        majority(specs.continuation),
        settings,
      ),
    },
  };
}
