import assert from "node:assert/strict";
import { access, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import testCase from "node:test";
import { NotFoundException } from "@nestjs/common";
import { DocumentsService } from "../src/documents/documents.service.js";

const documentId = "a0b1c2d3-e4f5-4678-9abc-def012345678";

testCase("deletes document metadata and safely removes the generated original file", async () => {
  const directory = await mkdtemp(join(tmpdir(), "documind-delete-"));
  const fileName = "a0b1c2d3-e4f5-4678-9abc-def012345678.txt";
  const filePath = join(directory, fileName);
  await writeFile(filePath, "sample");
  const previousUploadDir = process.env.UPLOAD_DIR;
  process.env.UPLOAD_DIR = directory;
  const statements: string[] = [];
  const pool = {
    query: async (sql: string) => {
      statements.push(sql);
      if (sql.startsWith("SELECT stored_name")) {
        return { rows: [{ stored_name: fileName }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
  };
  const service = new DocumentsService(pool as never, {} as never);

  try {
    const result = await service.deleteDocument(documentId);
    assert.equal(result.deleted, true);
    assert.equal(result.originalFileRemoved, true);
    assert.ok(statements.some((sql) => sql.startsWith("DELETE FROM documents")));
    await assert.rejects(access(filePath));
  } finally {
    if (previousUploadDir === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = previousUploadDir;
    await rm(directory, { recursive: true, force: true });
  }
});

testCase("returns not found for missing document deletion", async () => {
  const pool = { query: async () => ({ rows: [], rowCount: 0 }) };
  const service = new DocumentsService(pool as never, {} as never);
  await assert.rejects(service.deleteDocument(documentId), NotFoundException);
});
