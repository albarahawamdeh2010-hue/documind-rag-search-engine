import assert from "node:assert/strict";
import testCase from "node:test";
import { BadRequestException } from "@nestjs/common";
import { EvaluationService } from "../src/evaluation/evaluation.service.js";

testCase("runs a labelled retrieval benchmark and reports aggregate metrics", async () => {
  const search = {
    search: async () => [
      { chunkId: "relevant-1" },
      { chunkId: "other" },
      { chunkId: "relevant-2" },
    ],
    isHybridSearchConfigured: () => false,
  };
  const service = new EvaluationService(search as never);
  const result = await service.evaluateRetrieval([{
    query: "deployment approval",
    relevantChunkIds: ["relevant-1", "relevant-2"],
  }], 3);

  assert.equal(result.retrievalMode, "keyword");
  assert.equal(result.aggregate.caseCount, 1);
  assert.equal(result.aggregate.recallAtK, 1);
  assert.equal(result.cases[0]?.retrievedChunkIds.length, 3);
});

testCase("rejects invalid evaluation input before searching", async () => {
  const search = { search: async () => [], isHybridSearchConfigured: () => false };
  const service = new EvaluationService(search as never);
  await assert.rejects(service.evaluateRetrieval([], 5), BadRequestException);
  await assert.rejects(service.evaluateRetrieval([{
    query: "x",
    relevantChunkIds: ["id"],
  }], 5), BadRequestException);
  await assert.rejects(service.evaluateRetrieval([{
    query: "valid query",
    relevantChunkIds: [],
  }], 5), BadRequestException);
});

testCase("evaluates answer overlap and citation precision/recall", () => {
  const search = { search: async () => [], isHybridSearchConfigured: () => false };
  const service = new EvaluationService(search as never);
  const result = service.evaluateAnswers([{
    answer: "The policy starts in January.",
    referenceAnswer: "The policy begins in January.",
    citedChunkIds: ["source-1", "source-extra"],
    relevantChunkIds: ["source-1"],
  }]);
  assert.equal(result.caseCount, 1);
  assert.equal(result.aggregate.citationPrecision, 0.5);
  assert.equal(result.aggregate.citationRecall, 1);
  assert.match(result.note, /do not prove semantic faithfulness/);
});
