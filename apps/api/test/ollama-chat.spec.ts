import assert from "node:assert/strict";
import testCase from "node:test";
import { OllamaChatService } from "../src/ai/ollama-chat.service.js";

const passage = {
  chunkId: "chunk-1",
  documentId: "doc-1",
  documentName: "guide.pdf",
  pageNumber: 2,
  startOffset: 0,
  endOffset: 40,
  tokenCount: 8,
  snippet: "sample",
  content: "The policy takes effect in January.",
  score: 0.5,
};

testCase("validates local model citations against retrieved passage IDs", async () => {
  const previousUrl = process.env.OLLAMA_BASE_URL;
  const previousFetch = globalThis.fetch;
  process.env.OLLAMA_BASE_URL = "http://127.0.0.1:11434";
  globalThis.fetch = (async () => new Response(JSON.stringify({
    message: {
      content: JSON.stringify({
        answer: "The policy takes effect in January. [1]",
        citation_numbers: [1, 9, 1],
        abstained: false,
      }),
    },
  }), { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;

  try {
    const result = await new OllamaChatService().generateAnswer("When?", [passage]);
    assert.equal(result.answer, "The policy takes effect in January. [1]");
    assert.deepEqual(result.citationNumbers, [1]);
    assert.equal(result.abstained, false);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.OLLAMA_BASE_URL;
    else process.env.OLLAMA_BASE_URL = previousUrl;
  }
});

testCase("rejects malformed model response schemas", async () => {
  const previousUrl = process.env.OLLAMA_BASE_URL;
  const previousFetch = globalThis.fetch;
  process.env.OLLAMA_BASE_URL = "http://127.0.0.1:11434";
  globalThis.fetch = (async () => new Response(JSON.stringify({
    message: { content: JSON.stringify({ answer: "unsupported shape" }) },
  }), { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;

  try {
    await assert.rejects(
      new OllamaChatService().generateAnswer("Question?", [passage]),
      /invalid answer schema/,
    );
  } finally {
    globalThis.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.OLLAMA_BASE_URL;
    else process.env.OLLAMA_BASE_URL = previousUrl;
  }
});
