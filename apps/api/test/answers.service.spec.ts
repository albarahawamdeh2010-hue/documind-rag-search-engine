import assert from "node:assert/strict";
import testCase from "node:test";
import { AnswersService } from "../src/answers/answers.service.js";

const result = {
  chunkId: "chunk-1",
  documentId: "doc-1",
  documentName: "policy.pdf",
  pageNumber: 3,
  startOffset: 0,
  endOffset: 45,
  tokenCount: 9,
  snippet: "policy excerpt",
  content: "The policy begins on January 1.",
  score: 0.7,
};

testCase("abstains when retrieval finds no evidence", async () => {
  const search = { search: async () => [], isHybridSearchConfigured: () => false };
  const chat = { generateAnswer: async () => { throw new Error("must not call model"); } };
  const service = new AnswersService(search as never, chat as never);
  const answer = await service.answer("When does the policy begin?");
  assert.equal(answer.abstained, true);
  assert.deepEqual(answer.citations, []);
});

testCase("returns only validated source citations", async () => {
  const search = {
    search: async () => [result],
    isHybridSearchConfigured: () => true,
  };
  const chat = {
    generateAnswer: async () => ({
      answer: "The policy begins on January 1. [1]",
      citationNumbers: [1],
      abstained: false,
    }),
  };
  const service = new AnswersService(search as never, chat as never);
  const answer = await service.answer("When does the policy begin?");
  assert.equal(answer.abstained, false);
  assert.equal(answer.retrievalMode, "hybrid");
  assert.equal(answer.citations[0]?.documentName, "policy.pdf");
  assert.equal(answer.citations[0]?.pageNumber, 3);
});

testCase("withholds a non-abstaining answer that has no valid citations", async () => {
  const search = { search: async () => [result], isHybridSearchConfigured: () => false };
  const chat = {
    generateAnswer: async () => ({
      answer: "A guess.",
      citationNumbers: [],
      abstained: false,
    }),
  };
  const service = new AnswersService(search as never, chat as never);
  const answer = await service.answer("Question?");
  assert.equal(answer.abstained, true);
  assert.match(answer.answer, /withholding/);
  assert.deepEqual(answer.citations, []);
});
