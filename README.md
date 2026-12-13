# DocuMind

DocuMind is an intelligent document processing and retrieval-augmented generation (RAG) platform. It is being developed as a staged portfolio project, with an emphasis on traceable evidence, reliable retrieval, and measurable evaluation.

## Project status

**Milestone 1 — document ingestion:** repository foundation, API health endpoint, PDF/TXT upload, text extraction, page-level PDF provenance, PostgreSQL metadata storage, and a document-library interface. Automated tests and CI configuration are included; execution results are reported separately.

Chunking, embeddings, semantic retrieval, grounded answer generation, citations, and evaluation remain planned milestones. They are not represented as complete until implemented and tested.

## Technology

- **TypeScript / Node.js:** NestJS API and React frontend
- **JavaScript:** Node.js runtime and browser execution
- **SQL:** PostgreSQL schema and queries
- **HTML / CSS:** accessible web interface
- **PostgreSQL + pgvector:** planned storage for document metadata and vector embeddings

The initial implementation does not call an external AI provider. Provider integrations will be opt-in and configurable.

## Repository layout

```text
apps/
  api/       NestJS API
  web/       React + Vite frontend
docs/        Architecture and development notes
```

## Requirements

- Node.js 22 or newer
- npm 10 or newer
- Docker Desktop or Docker Engine with Compose

## Local development

1. Copy `.env.example` to `.env`.
2. Start PostgreSQL:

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

The API health response reports database connectivity separately from application availability.

## Zero-cost portfolio setup

DocuMind is published as a public source-code portfolio project. It does not currently have a hosted public API or hosted database, and no paid hosting is required to evaluate or run it locally.

The complete development stack runs on a developer's machine with Docker Compose and the commands above. This keeps the database, uploaded documents, and extracted content under the operator's control. The repository includes a GitHub Actions workflow for automated build and test checks.

A future operator can deploy the API and database to hosting they choose and configure their own connection strings. Any hosting, database, storage, or AI-provider charges belong to that operator and are not required by this repository's local development setup.

## Document ingestion API

- `POST /api/documents/upload`: multipart form upload with field name `file`; accepts PDF and UTF-8 TXT files up to 10 MB.
- `GET /api/documents`: returns the most recent 100 document summaries.

PDF extraction preserves page numbers as structured page metadata. TXT files are stored as extracted text without artificial page numbers. The original uploaded files are stored in the local `uploads/` directory by default; that directory is excluded from Git. The API does not expose the original file path or extracted document text through the listing endpoint.

Scanned PDFs that contain no extractable text are rejected in this milestone; OCR is not included yet.

## Automated checks

```bash
npm run build
npm test
```

GitHub Actions is configured to run both commands on pushes and pull requests to `main`.

## Planned milestones

1. Foundation and database connectivity
2. Secure document upload, extraction, and metadata persistence
3. Chunking with document and page provenance
4. Embedding generation and vector storage
5. Semantic retrieval and ranking
6. Evidence-grounded answers, citations, and abstention when evidence is insufficient
7. Retrieval and answer-quality evaluation
8. Integration tests, deployment, and documentation

## Engineering principles

- Keep document/page/chunk provenance attached to retrieved evidence.
- Do not present demo output as evidence of real model quality.
- Separate retrieval quality from answer quality and citation correctness.
- Never send documents to an external AI provider unless a provider is explicitly configured.
- Validate uploads and avoid committing secrets or private documents.

## License

A project license will be selected before public reuse is encouraged. Third-party packages retain their own licenses; see their package metadata and notices.
