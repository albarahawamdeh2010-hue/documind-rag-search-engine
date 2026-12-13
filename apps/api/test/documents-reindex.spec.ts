import assert from "node:assert/strict";
import testCase from "node:test";
import { ServiceUnavailableException } from "@nestjs/common";
import { DocumentsService } from "../src/documents/documents.service.js";

testCase("reindexes missing or stale embeddings transactionally", async () => {
  const statements: Array<{ sql: string; values?: unknown[] }> = [];
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      statements.push({ sql, values });
      return {
        rows: [{ id: "chunk-1", content: "A document passage." }],
        rowCount: 1,
      };
    },
    connect: async () => ({
      query: async (sql: string, values?: unknown[]) => {
        statements.push({ sql, values });
        return { rows: [], rowCount: 1 };
      },
      release: () => undefined,
    }),
  };
  const embeddingService = {
    isConfigured: () => true,
    getModelName: () => "nomic-embed-text",
    embedTexts: async (texts: string[]) =>
      texts.map(() => Array.from({ length: 768 }, () => 0.2)),
  };
  const service = new DocumentsService(pool as never, embeddingService as never);
  const result = await service.reindexDocument("a0b1c2d3-e4f5-4678-9abc-def012345678");

  assert.equal(result.indexedChunks, 1);
  assert.equal(result.model, "nomic-embed-text");
  assert.ok(statements.some((item) => item.sql.trim() === "BEGIN"));
  assert.ok(statements.some((item) => item.sql.includes("UPDATE document_chunks")));
  assert.ok(statements.some((item) => item.sql.trim() === "COMMIT"));
});

testCase("requires local Ollama before reindexing", async () => {
  const service = new DocumentsService(
    { query: async () => ({ rows: [] }) } as never,
    { isConfigured: () => false } as never,
  );
  await assert.rejects(
    service.reindexDocument("a0b1c2d3-e4f5-4678-9abc-def012345678"),
    ServiceUnavailableException,
  );
});
