import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildRow,
  solveSPD,
  fitRidge,
  predictRidge,
  forecast,
  seasonalNaive,
  persistence,
  mae,
  backtest,
  HORIZON,
  WEEK,
  FEATURE_NAMES,
} from "../src/model.js";

// A deterministic hourly series with a daily cycle, a slow trend and noise.
function syntheticSeries(days, { noise = 4, seed = 7 } = {}) {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
  const y = [];
  const hours = [];
  for (let i = 0; i < days * 24; i++) {
    const h = i % 24;
    hours.push(h);
    const daily = 30 * Math.sin((2 * Math.PI * (h - 6)) / 24) + 12 * Math.cos((4 * Math.PI * h) / 24);
    const trend = 60 + 25 * Math.sin((2 * Math.PI * i) / (24 * 11));
    y.push(trend + daily + noise * rand());
  }
  return { y, hours };
}

test("solveSPD solves a small symmetric positive-definite system", () => {
  const A = [
    [4, 1, 0],
    [1, 3, 1],
    [0, 1, 2],
  ];
  const b = [1, 2, 3];
  const x = solveSPD(A, b);
  const back = A.map((row) => row.reduce((s, v, j) => s + v * x[j], 0));
  back.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-10));
});

test("fitRidge recovers a known linear relationship", () => {
  const X = [];
  const y = [];
  for (let i = 0; i < 200; i++) {
    const a = Math.sin(i) * 10;
    const b = Math.cos(i * 0.7) * 5;
    X.push([a, b]);
    y.push(2 * a - 3 * b + 5);
  }
  const model = fitRidge(X, y, 1e-6);
  assert.ok(Math.abs(predictRidge(model, [1, 1]) - 4) < 1e-3);
  assert.ok(Math.abs(predictRidge(model, [-2, 3]) - -8) < 1e-3);
});

test("ridge penalty shrinks coefficients towards zero", () => {
  const X = Array.from({ length: 50 }, (_, i) => [i % 7, (i * 3) % 5]);
  const y = X.map(([a, b]) => 3 * a + b);
  const loose = fitRidge(X, y, 1e-6);
  const tight = fitRidge(X, y, 1e4);
  const norm = (m) => Math.hypot(...m.w);
  assert.ok(norm(tight) < norm(loose));
});

test("buildRow needs a full week of history", () => {
  const { y, hours } = syntheticSeries(10);
  assert.equal(buildRow(y, hours, WEEK - 1, 1), null);
  const row = buildRow(y, hours, WEEK + 24, 1);
  assert.equal(row.length, FEATURE_NAMES.length);
  assert.equal(row[0], y[WEEK + 23]);
  assert.equal(row[1], y[WEEK]);
});

test("buildRow never looks past the forecast origin", () => {
  const { y, hours } = syntheticSeries(12);
  const i = 250;
  const h = 6;
  const poisoned = y.slice();
  for (let k = i - h + 1; k < poisoned.length; k++) poisoned[k] = 1e9;
  assert.deepEqual(buildRow(poisoned, hours, i, h), buildRow(y, hours, i, h));
});

test("buildRow skips rows with missing values", () => {
  const { y, hours } = syntheticSeries(10);
  y[WEEK + 10] = NaN;
  assert.equal(buildRow(y, hours, WEEK + 20, 1), null);
});

test("forecast returns 24 non-negative values", () => {
  const { y, hours } = syntheticSeries(40);
  const f = forecast(y, hours, y.length - 30);
  assert.equal(f.length, HORIZON);
  f.forEach((v) => assert.ok(Number.isFinite(v) && v >= 0));
});

test("forecast ignores values after the origin", () => {
  const { y, hours } = syntheticSeries(40);
  const last = 30 * 24;
  const a = forecast(y, hours, last);
  const altered = y.slice();
  for (let k = last + 1; k < altered.length; k++) altered[k] = 999;
  assert.deepEqual(forecast(altered, hours, last), a);
});

test("baselines behave as defined", () => {
  const y = Array.from({ length: 100 }, (_, i) => i);
  assert.equal(seasonalNaive(y, 50, 3), 29);
  assert.equal(persistence(y, 50), 50);
});

test("mae ignores missing values", () => {
  assert.equal(mae([1, 2, NaN, 4], [2, 2, 5, 8]), (1 + 0 + 4) / 3);
});

test("backtest scores 14 full days and beats both baselines on a cyclical series", () => {
  const { y, hours } = syntheticSeries(70);
  const result = backtest(y, hours, y.length - 1, { days: 14 });
  assert.equal(result.hours, 14 * 24);
  assert.ok(result.mae.model < result.mae.seasonalNaive);
  assert.ok(result.mae.model < result.mae.persistence);
});
