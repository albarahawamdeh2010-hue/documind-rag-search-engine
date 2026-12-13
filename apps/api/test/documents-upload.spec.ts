import assert from "node:assert/strict";
import { access, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import testCase from "node:test";
import { ServiceUnavailableException } from "@nestjs/common";
import { DocumentsService } from "../src/documents/documents.service.js";

const embeddings = {
  isConfigured: () => false,
  embedTexts: async () => null,
};

async function makeUpload() {
  const directory = await mkdtemp(join(tmpdir(), "documind-upload-"));
  const filePath = join(directory, "source.txt");
  const content = Array.from({ length: 550 }, (_, index) => `word${index}`).join(" ");
  await writeFile(filePath, content, "utf8");
  const size = Buffer.byteLength(content);
  return {
    directory,
    file: {
      fieldname: "file",
      originalname: "source.txt",
      encoding: "7bit",
      mimetype: "text/plain",
      size,
      destination: directory,
      filename: "safe-generated-name.txt",
      path: filePath,
      buffer: Buffer.alloc(0),
    } as Express.Multer.File,
  };
}

testCase("persists document and all chunks in one transaction", async () => {
  const { directory, file } = await makeUpload();
  const statements: string[] = [];
  let chunkInserts = 0;
  let released = false;
  const client = {
    query: async (sql: string) => {
      statements.push(sql.trim());
      if (sql.includes("INSERT INTO documents")) {
        return {
          rows: [{
            id: "document-1",
            original_name: file.originalname,
            mime_type: file.mimetype,
            size_bytes: file.size,
            page_count: null,
            created_at: new Date("2026-12-13T00:00:00.000Z"),
          }],
        };
      }
      if (sql.includes("INSERT INTO document_chunks")) chunkInserts += 1;
      return { rows: [] };
    },
    release: () => { released = true; },
  };
  const pool = { connect: async () => client };
  const service = new DocumentsService(pool as never, embeddings as never);

  try {
    const summary = await service.saveUpload(file);
    assert.equal(summary.chunkCount, 2);
    assert.equal(chunkInserts, 2);
    assert.equal(statements[0], "BEGIN");
    assert.equal(statements.at(-1), "COMMIT");
    assert.equal(released, true);
    await access(file.path);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

testCase("rolls back and removes the uploaded file when chunk persistence fails", async () => {
  const { directory, file } = await makeUpload();
  const statements: string[] = [];
  const client = {
    query: async (sql: string) => {
      statements.push(sql.trim());
      if (sql.includes("INSERT INTO documents")) {
        return {
          rows: [{
            id: "document-1",
            original_name: file.originalname,
            mime_type: file.mimetype,
            size_bytes: file.size,
            page_count: null,
            created_at: new Date(),
          }],
        };
      }
      if (sql.includes("INSERT INTO document_chunks")) throw new Error("simulated chunk write failure");
      return { rows: [] };
    },
    release: () => undefined,
  };
  const pool = { connect: async () => client };
  const service = new DocumentsService(pool as never, embeddings as never);

  try {
    await assert.rejects(service.saveUpload(file), /simulated chunk write failure/);
    assert.ok(statements.includes("ROLLBACK"));
    await assert.rejects(access(file.path));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

testCase("removes uploaded files when database storage is not configured", async () => {
  const { directory, file } = await makeUpload();
  const service = new DocumentsService(null, embeddings as never);
  try {
    await assert.rejects(service.saveUpload(file), ServiceUnavailableException);
    await assert.rejects(access(file.path));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
