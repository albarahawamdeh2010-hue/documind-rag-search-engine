import assert from "node:assert/strict";
import testCase from "node:test";
import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";
import { SearchService } from "../src/search/search.service.js";

testCase("search validates query length and result limits", async () => {
  const service = new SearchService(null);
  await assert.rejects(service.search(" "), BadRequestException);
  await assert.rejects(service.search("x"), BadRequestException);
  await assert.rejects(service.search("valid query", 0), BadRequestException);
  await assert.rejects(service.search("valid query", 21), BadRequestException);
});

testCase("search requires a configured database", async () => {
  const service = new SearchService(null);
  await assert.rejects(service.search("useful query"), ServiceUnavailableException);
});

testCase("search uses parameterized SQL and maps source provenance", async () => {
  let capturedQuery = "";
  let capturedValues: unknown[] = [];
  const fakePool = {
    query: async (query: string, values: unknown[]) => {
      capturedQuery = query;
      capturedValues = values;
      return {
        rows: [{
          chunk_id: "chunk-1",
          document_id: "doc-1",
          document_name: "handbook.pdf",
          page_number: 4,
          start_offset: 10,
          end_offset: 80,
          token_count: 12,
          snippet: "Evidence <b>snippet</b>",
          content: "Evidence passage content",
          score: "0.42",
        }],
      };
    },
  };
  const service = new SearchService(fakePool as never);
  const results = await service.search("  evidence query  ", 5);

  assert.deepEqual(capturedValues, ["evidence query", 5]);
  assert.match(capturedQuery, /websearch_to_tsquery/);
  assert.match(capturedQuery, /WHERE c\.search_vector/);
  assert.equal(results[0]?.documentName, "handbook.pdf");
  assert.equal(results[0]?.pageNumber, 4);
  assert.equal(results[0]?.score, 0.42);
});

testCase("hybrid retrieval combines vector and lexical rankings", async () => {
  let capturedQuery = "";
  let capturedValues: unknown[] = [];
  const fakePool = {
    query: async (query: string, values: unknown[]) => {
      capturedQuery = query;
      capturedValues = values;
      return { rows: [] };
    },
  };
  const fakeEmbeddings = {
    isConfigured: () => true,
    getModelName: () => "nomic-embed-text",
    embedTexts: async () => [Array.from({ length: 768 }, () => 0.2)],
  };
  const service = new SearchService(fakePool as never, fakeEmbeddings as never);
  const results = await service.search("semantic search query", 6);

  assert.deepEqual(results, []);
  assert.match(capturedQuery, /semantic AS/);
  assert.match(capturedQuery, /vector_cosine_ops|<=>/);
  assert.match(capturedQuery, /UNION ALL/);
  assert.equal(capturedValues[0], "semantic search query");
  assert.equal(capturedValues[1], 6);
  assert.equal(String(capturedValues[2]).startsWith("["), true);
  assert.equal(capturedValues[3], "nomic-embed-text");
});
