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
5. Generate embeddings through an explicitly configured provider.
6. Store vectors and retrieve relevant chunks using pgvector.
7. Build answers from retrieved evidence and return source references.
8. Evaluate retrieval, answer support, and citation correctness independently.

## Evidence and evaluation

A retrieved passage should retain its document ID, page number where available, chunk ID, and text offsets where practical. The answer API should return structured citations that point to retrieved passages, not merely list document titles.

Retrieval evaluation will use labelled queries and relevant passage identifiers. Answer evaluation will separately measure relevance, evidence support, and citation correctness. The system should abstain when the retrieved material does not adequately support an answer.

## Provider and privacy boundary

No external model or embedding provider is configured in the initial foundation. Provider adapters will be explicit configuration choices. Before a provider is enabled, documentation must explain which text is transmitted and to whom. Development should use public or synthetic sample documents rather than sensitive files.

## Initial database

The initial bootstrap enables pgvector and creates a small migration bookkeeping table. Application tables and indexes will be added with versioned migrations in the document-ingestion milestone.
