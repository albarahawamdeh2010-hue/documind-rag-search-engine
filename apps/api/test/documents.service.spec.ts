import assert from "node:assert/strict";
import testCase from "node:test";
import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";
import { DocumentsService } from "../src/documents/documents.service.js";

const embedding = {
  isConfigured: () => false,
  embedTexts: async () => null,
};

testCase("lists chunks with page and character provenance", async () => {
  const documentId = "a0b1c2d3-e4f5-4678-9abc-def012345678";
  let values: unknown[] = [];
  const pool = {
    query: async (_query: string, params: unknown[]) => {
      values = params;
      return {
        rows: [{
          id: "chunk-1",
          chunk_index: 0,
          page_number: 2,
          start_offset: 20,
          end_offset: 90,
          token_count: 12,
          content: "A source passage.",
        }],
      };
    },
  };
  const service = new DocumentsService(pool as never, embedding as never);
  const chunks = await service.listChunks(documentId);
  assert.deepEqual(values, [documentId]);
  assert.equal(chunks[0]?.pageNumber, 2);
  assert.equal(chunks[0]?.startOffset, 20);
  assert.equal(chunks[0]?.content, "A source passage.");
});

testCase("rejects malformed document identifiers", async () => {
  const service = new DocumentsService(null, embedding as never);
  await assert.rejects(service.listChunks("not-a-uuid"), BadRequestException);
});

testCase("reports unavailable storage when listing chunks without a database", async () => {
  const service = new DocumentsService(null, embedding as never);
  await assert.rejects(
    service.listChunks("a0b1c2d3-e4f5-4678-9abc-def012345678"),
    ServiceUnavailableException,
  );
});
