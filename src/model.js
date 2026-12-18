// Bangladesh Air Quality Forecast, by Ishmam Ahmed (https://github.com/Ishmam0Ahmed)
//
// Forecasting model: direct multi-horizon ridge regression on lagged PM2.5.
//
// For every horizon h = 1..24 a separate linear model predicts y[t] from
// information that is at least h hours old at forecast time:
//   y[t-h]                last observed value
//   y[t-24], y[t-48]      same hour on the two previous days
//   y[t-168]              same hour one week earlier
//   mean(y[t-h-23..t-h])  average of the last 24 observed hours
//   sin/cos of the target hour (daily and half-daily cycles)
//
// Everything here is pure (no DOM, no network) so it runs in Node for tests.

export const HORIZON = 24;
export const WEEK = 168;
export const FEATURE_NAMES = [
  "last observed value",
  "same hour yesterday",
  "same hour 2 days ago",
  "same hour last week",
  "24-hour mean",
  "hour of day (sin, 24 h)",
  "hour of day (cos, 24 h)",
  "hour of day (sin, 12 h)",
  "hour of day (cos, 12 h)",
];

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** Feature row for target index i at horizon h, or null if history is missing. */
export function buildRow(y, hours, i, h) {
  const origin = i - h;
  if (i - WEEK < 0 || origin - 23 < 0) return null;
  const lagged = [y[origin], y[i - 24], y[i - 48], y[i - WEEK]];
  if (!lagged.every(isNum)) return null;

  let sum = 0;
  for (let k = origin - 23; k <= origin; k++) {
    if (!isNum(y[k])) return null;
    sum += y[k];
  }
  const a = (2 * Math.PI * hours[i]) / 24;
  return [...lagged, sum / 24, Math.sin(a), Math.cos(a), Math.sin(2 * a), Math.cos(2 * a)];
}

/** Solve A x = b for a small dense symmetric positive-definite A (Cholesky). */
export function solveSPD(A, b) {
  const n = A.length;
  const L = Array.from({ length: n }, () => new Float64Array(n));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let s = A[i][j];
      for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      if (i === j) {
        if (s <= 0) throw new Error("Matrix is not positive definite");
        L[i][i] = Math.sqrt(s);
      } else {
        L[i][j] = s / L[j][j];
      }
    }
  }
  const z = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = b[i];
    for (let k = 0; k < i; k++) s -= L[i][k] * z[k];
    z[i] = s / L[i][i];
  }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = z[i];
    for (let k = i + 1; k < n; k++) s -= L[k][i] * x[k];
    x[i] = s / L[i][i];
  }
  return Array.from(x);
}

/**
 * Ridge regression on standardised features. The intercept is not penalised.
 * Returns a model object usable with predictRidge().
 */
export function fitRidge(X, y, lambda = 1) {
  const n = X.length;
  const p = X[0].length;
  const mean = new Array(p).fill(0);
  const std = new Array(p).fill(0);
  for (const row of X) row.forEach((v, j) => (mean[j] += v / n));
  for (const row of X) row.forEach((v, j) => (std[j] += (v - mean[j]) ** 2 / n));
  for (let j = 0; j < p; j++) std[j] = Math.sqrt(std[j]) || 1;
  const yMean = y.reduce((s, v) => s + v, 0) / n;

  const A = Array.from({ length: p }, () => new Array(p).fill(0));
  const b = new Array(p).fill(0);
  for (let r = 0; r < n; r++) {
    const z = X[r].map((v, j) => (v - mean[j]) / std[j]);
    const t = y[r] - yMean;
    for (let i = 0; i < p; i++) {
      b[i] += z[i] * t;
      for (let j = 0; j <= i; j++) A[i][j] += z[i] * z[j];
    }
  }
  for (let i = 0; i < p; i++) {
    for (let j = 0; j < i; j++) A[j][i] = A[i][j];
    A[i][i] += lambda;
  }
  return { w: solveSPD(A, b), mean, std, yMean };
}

export function predictRidge(model, row) {
  let s = model.yMean;
  for (let j = 0; j < row.length; j++) s += model.w[j] * ((row[j] - model.mean[j]) / model.std[j]);
  return s;
}

/**
 * Forecast the HORIZON hours after index `last` (the last observed hour).
 * Only targets up to `last` are used for training, so nothing leaks from the future.
 * Rows needing values after `last` are never built: for target i = last + h,
 * the newest input is y[last].
 */
export function forecast(y, hours, last, { lambda = 1, trainDays = 60 } = {}) {
  const first = Math.max(0, last - trainDays * 24);
  const out = [];
  for (let h = 1; h <= HORIZON; h++) {
    const X = [];
    const t = [];
    for (let i = first; i <= last; i++) {
      if (!isNum(y[i])) continue;
      const row = buildRow(y, hours, i, h);
      if (row) {
        X.push(row);
        t.push(y[i]);
      }
    }
    const target = last + h;
    const row = buildRow(y, hours, target, h);
    let value;
    if (X.length > 2 * FEATURE_NAMES.length && row) {
      value = predictRidge(fitRidge(X, t, lambda), row);
    } else {
      value = seasonalNaive(y, last, h);
    }
    out.push(Math.max(0, value));
  }
  return out;
}

/** Baseline: the value at the same hour on the previous day. */
export function seasonalNaive(y, last, h) {
  const v = y[last + h - 24];
  return isNum(v) ? v : y[last];
}

/** Baseline: repeat the last observed value. */
export function persistence(y, last) {
  return y[last];
}

export function mae(actual, predicted) {
  let s = 0;
  let n = 0;
  for (let i = 0; i < actual.length; i++) {
    if (isNum(actual[i]) && isNum(predicted[i])) {
      s += Math.abs(actual[i] - predicted[i]);
      n++;
    }
  }
  return n ? s / n : NaN;
}

/**
 * Rolling-origin backtest over the `days` most recent fully observed days.
 * Each origin is retrained from scratch using only data before it.
 */
export function backtest(y, hours, last, { days = 14, lambda = 1, trainDays = 60 } = {}) {
  const actual = [];
  const preds = { model: [], seasonalNaive: [], persistence: [] };
  for (let k = days; k >= 1; k--) {
    const origin = last - k * HORIZON;
    if (origin - WEEK - 24 < 0) continue;
    const f = forecast(y, hours, origin, { lambda, trainDays });
    for (let h = 1; h <= HORIZON; h++) {
      actual.push(y[origin + h]);
      preds.model.push(f[h - 1]);
      preds.seasonalNaive.push(seasonalNaive(y, origin, h));
      preds.persistence.push(persistence(y, origin));
    }
  }
  return {
    hours: actual.length,
    mae: {
      model: mae(actual, preds.model),
      seasonalNaive: mae(actual, preds.seasonalNaive),
      persistence: mae(actual, preds.persistence),
    },
  };
}
