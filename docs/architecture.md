# DocuMind architecture

## Current foundation

The repository is an npm workspace with two applications:

- `apps/api`: NestJS application written in TypeScript.
- `apps/web`: React application written in TypeScript and rendered in the browser.

PostgreSQL is provided locally through Docker Compose using the pgvector image. The initial SQL enables the `vector` extension. The API exposes `GET /api/health`, which checks database connectivity when `DATABASE_URL` is configured.

## Planned document pipeline

1. Validate an uploaded file's type, size, and content.
2. Extract text and preserve page-level provenance.
3. Split extracted text into chunks with stable identifiers.
4. Store document metadata and chunk text in PostgreSQL.
5. Generate 768-dimensional embeddings through an explicitly configured local Ollama provider.
6. Store vectors in pgvector and combine cosine-nearest-neighbor retrieval with PostgreSQL full-text ranking using reciprocal-rank fusion.
7. Build answers from retrieved evidence and return source references.
8. Evaluate retrieval, answer support, and citation correctness independently.

## Evidence and evaluation

A retrieved passage should retain its document ID, page number where available, chunk ID, and text offsets where practical. The answer API should return structured citations that point to retrieved passages, not merely list document titles.

Retrieval evaluation will use labelled queries and relevant passage identifiers. Answer evaluation will separately measure relevance, evidence support, and citation correctness. The system should abstain when the retrieved material does not adequately support an answer.

## Provider and privacy boundary

Keyword search works without an AI provider. Optional embeddings use a locally running Ollama instance at a configurable base URL; the default embedding model is `nomic-embed-text` and the database expects 768 dimensions. The Ollama setting is commented out in `.env.example`, so no model service is contacted by default. When enabled, document chunks and search queries are sent only to the configured local Ollama endpoint. No hosted AI API key or paid service is required. Development should use public or synthetic sample documents rather than sensitive files.

## Initial database

The initial bootstrap enables pgvector and creates a small migration bookkeeping table. The API initializes idempotent document and chunk tables, a PostgreSQL GIN full-text index, and a pgvector HNSW cosine index. Document and chunk records are committed in one database transaction.
