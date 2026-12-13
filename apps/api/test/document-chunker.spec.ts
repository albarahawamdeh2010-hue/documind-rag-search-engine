import assert from "node:assert/strict";
import testCase from "node:test";
import { chunkDocument } from "../src/documents/document-chunker.js";

testCase("chunks long text with overlap and exact source offsets", () => {
  const source = "one two three four five six seven eight nine ten";
  const chunks = chunkDocument(source, [], { maxWords: 4, overlapWords: 1 });

  assert.equal(chunks.length, 3);
  assert.deepEqual(chunks.map((chunk) => chunk.content), [
    "one two three four",
    "four five six seven",
    "seven eight nine ten",
  ]);
  for (const chunk of chunks) {
    assert.equal(
      source.slice(chunk.startOffset, chunk.endOffset),
      chunk.content,
    );
    assert.equal(chunk.pageNumber, null);
  }
});

testCase("keeps PDF page provenance and never mixes pages", () => {
  const chunks = chunkDocument("", [
    { pageNumber: 1, text: "first page content" },
    { pageNumber: 2, text: "second page content" },
  ], { maxWords: 2, overlapWords: 0 });

  assert.deepEqual(chunks.map((chunk) => chunk.pageNumber), [1, 1, 2, 2]);
  assert.equal(chunks[2]?.content, "second page");
});

testCase("returns no chunks for empty text", () => {
  assert.deepEqual(chunkDocument("   ", []), []);
});

testCase("rejects invalid chunking configuration", () => {
  assert.throws(
    () => chunkDocument("some words", [], { maxWords: 5, overlapWords: 5 }),
    /overlapWords/,
  );
  assert.throws(
    () => chunkDocument("some words", [], { maxWords: 0 }),
    /maxWords/,
  );
});

testCase("does not lose a short final segment", () => {
  const chunks = chunkDocument("a b c d e", [], {
    maxWords: 3,
    overlapWords: 1,
  });
  assert.deepEqual(chunks.map((chunk) => chunk.content), ["a b c", "c d e"]);
});
