import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import testCase from "node:test";
import { NestFactory } from "@nestjs/core";
import type { Server } from "node:http";
import { AppModule } from "../src/app.module.js";

testCase("HTTP integration: upload, chunk, search, evaluate, abstain, and delete", {
  skip: !process.env.DATABASE_URL,
}, async () => {
  const previousOllamaUrl = process.env.OLLAMA_BASE_URL;
  delete process.env.OLLAMA_BASE_URL;
  const app = await NestFactory.create(AppModule, { logger: ["error"] });
  let baseUrl = "";
  let documentId: string | undefined;

  try {
    app.setGlobalPrefix("api");
    await app.init();
    await app.listen(0, "127.0.0.1");
    const address = (app.getHttpServer() as Server).address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;

    const health = await fetch(`${baseUrl}/api/health`);
    const healthBody = await health.json() as { status: string; database: string };
    assert.equal(health.status, 200);
    assert.equal(healthBody.database, "connected");

    const form = new FormData();
    form.append(
      "file",
      new Blob(
        ["The deployment approval policy requires a review before every production release."],
        { type: "text/plain" },
      ),
      "http-integration.txt",
    );
    const upload = await fetch(`${baseUrl}/api/documents/upload`, {
      method: "POST",
      body: form,
    });
    const uploadBody = await upload.text();
    assert.equal(upload.status, 201, uploadBody);
    const uploaded = JSON.parse(uploadBody) as { id: string; chunkCount: number };
    documentId = uploaded.id;
    assert.equal(uploaded.chunkCount, 1);

    const chunksResponse = await fetch(`${baseUrl}/api/documents/${documentId}/chunks`);
    const chunks = await chunksResponse.json() as Array<{ id: string; content: string }>;
    assert.equal(chunksResponse.status, 200);
    assert.equal(chunks.length, 1);
    assert.match(chunks[0]!.content, /deployment approval policy/);

    const searchResponse = await fetch(`${baseUrl}/api/search`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: "deployment approval", limit: 5 }),
    });
    const search = await searchResponse.json() as {
      mode: string;
      results: Array<{ chunkId: string; documentName: string }>;
    };
    assert.equal(searchResponse.status, 201);
    assert.equal(search.mode, "keyword");
    assert.equal(search.results[0]?.chunkId, chunks[0]?.id);
    assert.equal(search.results[0]?.documentName, "http-integration.txt");

    const evaluationResponse = await fetch(`${baseUrl}/api/evaluations/retrieval`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        k: 5,
        cases: [{
          query: "deployment approval",
          relevantChunkIds: [chunks[0]!.id],
        }],
      }),
    });
    const evaluation = await evaluationResponse.json() as {
      aggregate: { recallAtK: number; caseCount: number };
    };
    assert.equal(evaluationResponse.status, 201);
    assert.equal(evaluation.aggregate.recallAtK, 1);
    assert.equal(evaluation.aggregate.caseCount, 1);

    const deleteResponse = await fetch(`${baseUrl}/api/documents/${documentId}`, {
      method: "DELETE",
    });
    const deletion = await deleteResponse.json() as { deleted: boolean; originalFileRemoved: boolean };
    assert.equal(deleteResponse.status, 200);
    assert.equal(deletion.deleted, true);
    assert.equal(deletion.originalFileRemoved, true);
    documentId = undefined;

    const noEvidenceResponse = await fetch(`${baseUrl}/api/answers`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question: "What does the document say?", limit: 5 }),
    });
    const noEvidence = await noEvidenceResponse.json() as { abstained: boolean; citations: unknown[] };
    assert.equal(noEvidenceResponse.status, 201);
    assert.equal(noEvidence.abstained, true);
    assert.deepEqual(noEvidence.citations, []);
  } finally {
    if (documentId && baseUrl) {
      await fetch(`${baseUrl}/api/documents/${documentId}`, { method: "DELETE" }).catch(() => undefined);
    }
    await app.close();
    if (previousOllamaUrl === undefined) delete process.env.OLLAMA_BASE_URL;
    else process.env.OLLAMA_BASE_URL = previousOllamaUrl;
  }
});
