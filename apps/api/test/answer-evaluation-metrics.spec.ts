import assert from "node:assert/strict";
import testCase from "node:test";
import { evaluateAnswerQuality } from "../src/evaluation/answer-evaluation-metrics.js";

testCase("measures reference token overlap and citation correctness", () => {
  const metrics = evaluateAnswerQuality(
    "The policy starts in January.",
    "The policy begins in January.",
    ["chunk-a", "chunk-x", "chunk-a"],
    ["chunk-a", "chunk-b"],
  );
  assert.ok(metrics.tokenF1 > 0.5 && metrics.tokenF1 < 1);
  assert.equal(metrics.citationPrecision, 0.5);
  assert.equal(metrics.citationRecall, 0.5);
  assert.equal(metrics.citationF1, 0.5);
  assert.equal(metrics.citedCount, 2);
});

testCase("handles empty answers without producing NaN", () => {
  const metrics = evaluateAnswerQuality("", "expected answer", [], ["chunk-a"]);
  assert.equal(metrics.tokenF1, 0);
  assert.equal(metrics.citationF1, 0);
  assert.ok(Number.isFinite(metrics.tokenPrecision));
});

testCase("requires labelled relevant citations", () => {
  assert.throws(
    () => evaluateAnswerQuality("answer", "reference", [], []),
    /relevant citation ID/,
  );
});
