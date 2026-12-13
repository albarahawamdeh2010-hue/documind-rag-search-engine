import assert from "node:assert/strict";
import testCase from "node:test";
import { ServiceUnavailableException } from "@nestjs/common";
import { EMBEDDING_DIMENSIONS, OllamaEmbeddingService } from "../src/ai/ollama-embedding.service.js";

testCase("returns null when the local provider is not configured", async () => {
  const previous = process.env.OLLAMA_BASE_URL;
  delete process.env.OLLAMA_BASE_URL;
  try {
    assert.equal(await new OllamaEmbeddingService().embedTexts(["sample"]), null);
  } finally {
    if (previous === undefined) delete process.env.OLLAMA_BASE_URL;
    else process.env.OLLAMA_BASE_URL = previous;
  }
});

testCase("requests local embeddings and validates vector dimensions", async () => {
  const previousUrl = process.env.OLLAMA_BASE_URL;
  const previousModel = process.env.OLLAMA_EMBEDDING_MODEL;
  const previousFetch = globalThis.fetch;
  process.env.OLLAMA_BASE_URL = "http://127.0.0.1:11434/";
  process.env.OLLAMA_EMBEDDING_MODEL = "nomic-embed-text";
  let requestBody: Record<string, unknown> | undefined;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    assert.equal(String(input), "http://127.0.0.1:11434/api/embed");
    requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return new Response(JSON.stringify({
      embeddings: [Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0.125)],
    }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;

  try {
    const result = await new OllamaEmbeddingService().embedTexts(["test passage"]);
    assert.equal(requestBody?.model, "nomic-embed-text");
    assert.deepEqual(requestBody?.input, ["test passage"]);
    assert.equal(result?.[0]?.length, EMBEDDING_DIMENSIONS);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.OLLAMA_BASE_URL;
    else process.env.OLLAMA_BASE_URL = previousUrl;
    if (previousModel === undefined) delete process.env.OLLAMA_EMBEDDING_MODEL;
    else process.env.OLLAMA_EMBEDDING_MODEL = previousModel;
  }
});

testCase("rejects embedding vectors with the wrong dimensions", async () => {
  const previousUrl = process.env.OLLAMA_BASE_URL;
  const previousFetch = globalThis.fetch;
  process.env.OLLAMA_BASE_URL = "http://127.0.0.1:11434";
  globalThis.fetch = (async () => new Response(
    JSON.stringify({ embeddings: [[0.1, 0.2]] }),
    { status: 200, headers: { "content-type": "application/json" } },
  )) as typeof fetch;
  try {
    await assert.rejects(
      new OllamaEmbeddingService().embedTexts(["test"]),
      ServiceUnavailableException,
    );
  } finally {
    globalThis.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.OLLAMA_BASE_URL;
    else process.env.OLLAMA_BASE_URL = previousUrl;
  }
});
