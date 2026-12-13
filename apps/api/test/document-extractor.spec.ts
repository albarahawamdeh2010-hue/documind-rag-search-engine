import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { extractDocument } from "../src/documents/document-extractor.js";

test("extracts UTF-8 text files and normalizes line endings", async () => {
  const directory = await mkdtemp(join(tmpdir(), "documind-"));
  const filePath = join(directory, "sample.txt");
  try {
    await writeFile(filePath, "First line\r\nSecond line", "utf8");
    const result = await extractDocument(filePath, "text/plain");
    assert.equal(result.text, "First line\nSecond line");
    assert.equal(result.pageCount, null);
    assert.deepEqual(result.pages, []);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("rejects text files containing null bytes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "documind-"));
  const filePath = join(directory, "invalid.txt");
  try {
    await writeFile(filePath, Buffer.from([0x61, 0x00, 0x62]));
    await assert.rejects(
      extractDocument(filePath, "text/plain"),
      /cannot contain null bytes/,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("rejects unsupported document types", async () => {
  const directory = await mkdtemp(join(tmpdir(), "documind-"));
  const filePath = join(directory, "unknown.bin");
  try {
    await writeFile(filePath, "content");
    await assert.rejects(
      extractDocument(filePath, "application/octet-stream"),
      /Only PDF and plain-text/,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("rejects invalid PDF signatures", async () => {
  const directory = await mkdtemp(join(tmpdir(), "documind-"));
  const filePath = join(directory, "invalid.pdf");
  try {
    await writeFile(filePath, "not a PDF");
    await assert.rejects(
      extractDocument(filePath, "application/pdf"),
      /not a valid PDF/,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("rejects extracted text above the processing limit", async () => {
  const directory = await mkdtemp(join(tmpdir(), "documind-"));
  const filePath = join(directory, "large.txt");
  try {
    await writeFile(filePath, Buffer.alloc(5 * 1024 * 1024 + 1, 0x61));
    await assert.rejects(
      extractDocument(filePath, "text/plain"),
      /5 MB processing limit/,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
