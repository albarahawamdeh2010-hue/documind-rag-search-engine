# DocuMind

[![DocuMind CI](https://github.com/albarahawamdeh2010-hue/documind-rag-search-engine/actions/workflows/ci.yml/badge.svg)](https://github.com/albarahawamdeh2010-hue/documind-rag-search-engine/actions/workflows/ci.yml)

DocuMind is an evidence-focused document processing and retrieval-augmented generation (RAG) platform. It is designed to demonstrate full-stack TypeScript engineering, PostgreSQL search, vector retrieval, source provenance, and measurable answer quality.

## Current capabilities

- PDF and UTF-8 TXT upload with a 10 MB file-size limit.
- PDF text extraction with page-level provenance.
- Overlapping document chunks with stable indexes and source character offsets.
- Atomic persistence of document metadata and chunks in PostgreSQL.
- PostgreSQL full-text search with ranked passages and source snippets.
- Optional local Ollama embeddings stored in pgvector.
- Hybrid retrieval combining lexical and vector rankings using reciprocal-rank fusion.
- Optional local Ollama answer generation with structured, validated source citations.
- Abstention when no passages are retrieved or a generated answer has no valid citations.
- Labelled retrieval benchmark endpoint with precision@k, recall@k, MRR, and nDCG@k.
- React interface for uploading documents, viewing the library, and searching evidence.
- GitHub Actions build, test, dependency-audit, and PostgreSQL integration checks.

Features that depend on a local Ollama model are opt-in. Without Ollama, document ingestion and keyword search work without paid AI services.

## Technology

- **TypeScript / Node.js:** NestJS API and React frontend
- **JavaScript:** Node.js runtime and browser execution
- **SQL:** PostgreSQL schema, full-text ranking, and transactional persistence
- **HTML / CSS:** responsive web interface
- **PostgreSQL + pgvector:** document chunks, full-text search, vector storage, and HNSW indexing
- **Ollama (optional):** local embeddings and answer generation; no hosted AI API is required

## Repository layout

```text
apps/
  api/       NestJS API, document pipeline, search, and RAG services
  web/       React + Vite frontend
docs/        Architecture and development notes
```

## Requirements

- Node.js 22 or newer
- npm 10 or newer
- Docker Desktop or Docker Engine with Compose
- Optional: Ollama installed locally for vector search and answer generation

## Local development

1. Copy `.env.example` to `.env`.
2. Start PostgreSQL with pgvector:

   ```bash
   docker compose up -d db
   ```

3. Install dependencies:

   ```bash
   npm install
   ```

4. Start the API and web app in separate terminals:

   ```bash
   npm run dev:api
   npm run dev:web
   ```

5. Open the web app at http://localhost:5173 and check the API at http://localhost:3001/api/health.

The API creates its application tables and indexes when it starts with a configured `DATABASE_URL`.

## Optional local AI setup

Keyword search works without an AI model. To enable embeddings and grounded answer generation without paying for a hosted API:

1. Install and start Ollama locally.
2. Pull the default local models:

   ```bash
   ollama pull nomic-embed-text
   ollama pull qwen2.5:3b
   ```

3. Uncomment `OLLAMA_BASE_URL=http://localhost:11434` in `.env`. Optionally set `OLLAMA_EMBEDDING_MODEL` and `OLLAMA_CHAT_MODEL`.

The embedding model is expected to return 768 dimensions to match the pgvector column. When enabled, document chunks and search questions are sent to the configured local Ollama endpoint, not to a hosted AI provider. If the local model service is not configured, the application stays in keyword-search mode.

## API

- `GET /api/health`: application and database health.
- `POST /api/documents/upload`: multipart form upload using field name `file`; accepts PDF and UTF-8 TXT.
- `GET /api/documents`: most recent 100 document summaries, including chunk counts.
- `GET /api/documents/:id/chunks`: source chunks with page numbers and character offsets, useful for evidence inspection and creating labelled evaluation sets.
- `POST /api/documents/:id/reindex`: regenerate missing or stale vectors with the currently configured local embedding model.
- `DELETE /api/documents/:id`: delete a document and cascade-delete its chunks, then remove its generated local upload file.
- `POST /api/search`: ranked evidence retrieval. Body: `{"query":"your search terms","limit":8}`.
- `POST /api/answers`: evidence-grounded answer generation. Body: `{"question":"your question","limit":8}`. Requires local Ollama configuration.
- `POST /api/evaluations/retrieval`: evaluate labelled queries. Body: `{"k":5,"cases":[{"query":"deployment approval","relevantChunkIds":["chunk-uuid"]}]}`. Returns per-query and macro-averaged precision@k, recall@k, MRR, and nDCG@k.
- `POST /api/evaluations/answers`: compare labelled answers and cited chunk IDs against reference answers and relevant source IDs; returns token-overlap F1 and citation precision/recall/F1.

PDF page numbers and chunk offsets are retained with retrieved passages so citations can identify the evidence source. Search snippets are rendered as plain text. Scanned PDFs without extractable text are rejected; OCR is not included yet.

## Zero-cost portfolio setup

DocuMind is published as a public source-code portfolio project. It does not require paid hosting, a paid database, or a hosted AI API to run locally. Docker Compose provides a local PostgreSQL/pgvector database; Ollama is an optional local model service.

There is no hosted public API or database in this portfolio setup. Anyone choosing to deploy it can select and pay for their own hosting, storage, or provider services. The repository itself does not create paid resources.

## Quality checks

```bash
npm run build
npm test
npm audit --audit-level=high
```

GitHub Actions runs dependency auditing, API/frontend builds, unit tests, and PostgreSQL/pgvector integration checks on pushes and pull requests to `main`. Passing a build or unit test suite does not by itself prove that a local Ollama model will produce correct answers; retrieval and answer quality are evaluated separately.

See [the retrieval evaluation guide](docs/evaluation.md) for how to create a labelled gold set, run benchmarks, and interpret retrieval metrics.

## Engineering principles

- Preserve document, page, chunk, and source-offset provenance.
- Use parameterized SQL and transactional document/chunk writes.
- Keep local AI integrations opt-in and make provider data flows explicit.
- Treat model output as untrusted; validate citation identifiers against retrieved passages.
- Abstain rather than invent evidence when retrieval is empty or citations are invalid.
- Separate retrieval quality, answer relevance, faithfulness, and citation correctness.
- Do not present placeholder or demo output as proof of model quality.
- Never commit secrets, private documents, or local uploads.

## License

A project license will be selected before public reuse is encouraged. Third-party packages retain their own licenses; see their package metadata and notices.
