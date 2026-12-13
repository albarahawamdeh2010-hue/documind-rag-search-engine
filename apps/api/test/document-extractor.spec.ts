import assert from "node:assert/strict";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { extractDocument, parseOcrSidecar } from "../src/documents/document-extractor.js";

function createBlankPdf(): string {
  const header = "%PDF-1.4\n";
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Contents 4 0 R >>\nendobj\n",
    "4 0 obj\n<< /Length 0 >>\nstream\n\nendstream\nendobj\n",
  ];
  let body = header;
  const offsets = [0];
  for (const object of objects) {
    offsets.push(Buffer.byteLength(body, "utf8"));
    body += object;
  }
  const xrefOffset = Buffer.byteLength(body, "utf8");
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    body += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return body;
}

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

test("maps OCR sidecar form-feed page separators to page provenance", () => {
  assert.deepEqual(parseOcrSidecar("first scanned page\fsecond scanned page\f", 2), [
    { pageNumber: 1, text: "first scanned page" },
    { pageNumber: 2, text: "second scanned page" },
  ]);
});

test("rejects multipage OCR output when page boundaries are missing", () => {
  assert.throws(
    () => parseOcrSidecar("all pages concatenated", 3),
    /did not preserve page boundaries/,
  );
});

test("uses optional local OCR for a scanned PDF when enabled", async () => {
  const directory = await mkdtemp(join(tmpdir(), "documind-ocr-test-"));
  const filePath = join(directory, "scanned.pdf");
  const fakeOcrPath = join(directory, "fake-ocrmypdf");
  const previousEnabled = process.env.OCR_ENABLED;
  const previousCommand = process.env.OCRMY_PDF_PATH;
  try {
    await writeFile(filePath, createBlankPdf(), "utf8");
    await writeFile(
      fakeOcrPath,
      `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
const sidecar = args[args.indexOf("--sidecar") + 1];
fs.writeFileSync(sidecar, "recognized scanned text\\f", "utf8");
`,
      "utf8",
    );
    await chmod(fakeOcrPath, 0o755);
    process.env.OCR_ENABLED = "true";
    process.env.OCRMY_PDF_PATH = fakeOcrPath;

    const result = await extractDocument(filePath, "application/pdf");
    assert.equal(result.pageCount, 1);
    assert.deepEqual(result.pages, [{ pageNumber: 1, text: "recognized scanned text" }]);
    assert.match(result.text, /recognized scanned text/);
  } finally {
    if (previousEnabled === undefined) delete process.env.OCR_ENABLED;
    else process.env.OCR_ENABLED = previousEnabled;
    if (previousCommand === undefined) delete process.env.OCRMY_PDF_PATH;
    else process.env.OCRMY_PDF_PATH = previousCommand;
    await rm(directory, { recursive: true, force: true });
  }
});

test("explains how to enable OCR when scanned PDF OCR is disabled", async () => {
  const directory = await mkdtemp(join(tmpdir(), "documind-ocr-disabled-"));
  const filePath = join(directory, "scanned.pdf");
  const previousEnabled = process.env.OCR_ENABLED;
  try {
    await writeFile(filePath, createBlankPdf(), "utf8");
    delete process.env.OCR_ENABLED;
    await assert.rejects(
      extractDocument(filePath, "application/pdf"),
      /No extractable text.*OCR_ENABLED=true/,
    );
  } finally {
    if (previousEnabled === undefined) delete process.env.OCR_ENABLED;
    else process.env.OCR_ENABLED = previousEnabled;
    await rm(directory, { recursive: true, force: true });
  }
});
