import assert from "node:assert/strict";
import testCase from "node:test";
import { averageMetrics, evaluateRanking } from "../src/evaluation/evaluation-metrics.js";

testCase("calculates precision, recall, reciprocal rank, and nDCG", () => {
  const metrics = evaluateRanking(
    ["a", "x", "b", "y"],
    ["a", "b", "c"],
    4,
  );
  assert.equal(metrics.precisionAtK, 0.5);
  assert.equal(metrics.recallAtK, 2 / 3);
  assert.equal(metrics.reciprocalRank, 1);
  assert.ok(metrics.ndcgAtK > 0.70 && metrics.ndcgAtK < 0.71);
});

testCase("returns zero ranking scores when no relevant result is retrieved", () => {
  const metrics = evaluateRanking(["x", "y"], ["a"], 2);
  assert.equal(metrics.precisionAtK, 0);
  assert.equal(metrics.recallAtK, 0);
  assert.equal(metrics.reciprocalRank, 0);
  assert.equal(metrics.ndcgAtK, 0);
});

testCase("macro-averages evaluation cases", () => {
  const one = evaluateRanking(["a"], ["a"], 1);
  const two = evaluateRanking(["x"], ["a"], 1);
  const aggregate = averageMetrics([one, two]);
  assert.equal(aggregate.caseCount, 2);
  assert.equal(aggregate.precisionAtK, 0.5);
  assert.equal(aggregate.mrr, 0.5);
});

testCase("rejects empty ground truth and invalid k", () => {
  assert.throws(() => evaluateRanking(["a"], [], 1), /at least one relevant/);
  assert.throws(() => evaluateRanking(["a"], ["a"], 0), /positive integer/);
});
