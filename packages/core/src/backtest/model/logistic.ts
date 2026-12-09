export type Logistic = { intercept: number; weights: number[] };

export type FitSettings = { maxIterations: number; tolerance: number };

const sigmoid = (z: number): number => 1 / (1 + Math.exp(-z));

export function probability(model: Logistic, x: readonly number[]): number {
  let z = model.intercept;
  for (let j = 0; j < model.weights.length; j++) z += (model.weights[j] ?? 0) * (x[j] ?? 0);
  return sigmoid(z);
}

/** Solves A·x = b by Gaussian elimination with partial pivoting; A is square and positive definite here. */
function solve(a: number[][], b: number[]): number[] {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i] ?? 0]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(m[r]?.[col] ?? 0) > Math.abs(m[pivot]?.[col] ?? 0)) pivot = r;
    }
    [m[col], m[pivot]] = [m[pivot] ?? [], m[col] ?? []];
    const head = m[col] ?? [];
    for (let r = col + 1; r < n; r++) {
      const row = m[r] ?? [];
      const factor = (row[col] ?? 0) / (head[col] ?? 1);
      for (let c = col; c <= n; c++) row[c] = (row[c] ?? 0) - factor * (head[c] ?? 0);
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    const row = m[r] ?? [];
    let sum = row[n] ?? 0;
    for (let c = r + 1; c < n; c++) sum -= (row[c] ?? 0) * (x[c] ?? 0);
    x[r] = sum / (row[r] ?? 1);
  }
  return x;
}

/** A class with no example, or only examples, has no signal in the features: its rate, smoothed, is all there is. */
function constantModel(positives: number, n: number, width: number): Logistic {
  const rate = (positives + 0.5) / (n + 1);
  return { intercept: Math.log(rate / (1 - rate)), weights: new Array<number>(width).fill(0) };
}

/**
 * Ridge logistic regression by Newton steps. The intercept is not penalized. `lambda` is the penalty
 * on the squared weights, in the units of the standardized features.
 */
export function fitLogistic(
  x: readonly (readonly number[])[],
  y: readonly boolean[],
  lambda: number,
  { maxIterations, tolerance }: FitSettings,
): Logistic {
  const n = y.length;
  const width = x[0]?.length ?? 0;
  const positives = y.filter(Boolean).length;
  if (positives === 0 || positives === n) return constantModel(positives, n, width);

  const dim = width + 1;
  const beta = new Array<number>(dim).fill(0);
  for (let iteration = 0; iteration < maxIterations; iteration++) {
    const gradient = new Array<number>(dim).fill(0);
    const hessian = Array.from({ length: dim }, () => new Array<number>(dim).fill(0));
    for (let i = 0; i < n; i++) {
      const row = [1, ...(x[i] ?? [])];
      let z = 0;
      for (let j = 0; j < dim; j++) z += (beta[j] ?? 0) * (row[j] ?? 0);
      const p = sigmoid(z);
      const weight = p * (1 - p);
      const error = p - (y[i] ? 1 : 0);
      for (let j = 0; j < dim; j++) {
        gradient[j] = (gradient[j] ?? 0) + error * (row[j] ?? 0);
        const hessianRow = hessian[j] ?? [];
        for (let k = 0; k < dim; k++) {
          hessianRow[k] = (hessianRow[k] ?? 0) + weight * (row[j] ?? 0) * (row[k] ?? 0);
        }
      }
    }
    for (let j = 1; j < dim; j++) {
      gradient[j] = (gradient[j] ?? 0) + lambda * (beta[j] ?? 0);
      const hessianRow = hessian[j] ?? [];
      hessianRow[j] = (hessianRow[j] ?? 0) + lambda;
    }
    const step = solve(hessian, gradient);
    let largest = 0;
    for (let j = 0; j < dim; j++) {
      beta[j] = (beta[j] ?? 0) - (step[j] ?? 0);
      largest = Math.max(largest, Math.abs(step[j] ?? 0));
    }
    if (largest < tolerance) break;
  }
  return { intercept: beta[0] ?? 0, weights: beta.slice(1) };
}
