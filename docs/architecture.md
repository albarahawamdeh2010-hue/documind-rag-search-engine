# DocuMind architecture

## Application boundaries

The repository is an npm workspace with two applications:

- `apps/api`: NestJS application written in TypeScript.
- `apps/web`: React application written in TypeScript and rendered in the browser.

PostgreSQL with pgvector is the primary persistence and retrieval layer. The web app talks to the API; the API owns validation, extraction, persistence, retrieval, and answer orchestration.

## Ingestion and provenance pipeline

1. Validate the uploaded file extension, MIME type, size, and content.
2. Extract UTF-8 text or PDF text while retaining PDF page numbers.
3. If a PDF contains no selectable text and local OCR is explicitly enabled, invoke OCRmyPDF/Tesseract with bounded execution settings and parse page-separated sidecar text.
4. Reject empty, oversized, unsupported, and non-extractable documents.
5. Split source text into overlapping chunks.
6. Record each chunk's stable index, page number, source character offsets, and approximate word count.
7. Persist the document and all chunks in a single database transaction.

The extractor enforces a 10 MB upload limit at the API boundary, a 500-page PDF limit, and a 5 MB extracted-text limit. OCR is opt-in through `OCR_ENABLED=true`; it requires a local OCRmyPDF/Tesseract installation and is attempted only for PDFs with no selectable text. OCR has a configurable timeout (default 120 seconds, maximum 5 minutes), one worker, a 30-second per-page Tesseract timeout, and image pixel limits. Temporary input/output files are isolated in a generated temporary directory and removed after processing. Mixed PDFs with some text-bearing pages and some image-only pages are not OCR'd page-by-page in this version.

## Retrieval

Keyword retrieval uses PostgreSQL `websearch_to_tsquery`, `ts_rank_cd`, and a GIN index over a generated `tsvector` column.

When a local Ollama endpoint is explicitly configured, the API generates 768-dimensional embeddings using the configured embedding model (default `nomic-embed-text`). Vectors are stored in pgvector and indexed with HNSW cosine distance. Hybrid retrieval combines lexical and semantic rankings using reciprocal-rank fusion. If Ollama is not configured, keyword retrieval remains available without any model service.

Search results retain the document ID, document name, page number, chunk ID, source offsets, and passage text. The UI renders generated snippets as plain text rather than injecting model- or database-produced HTML.

## Grounded answer generation

Answer generation uses an optional local Ollama chat model (default `qwen2.5:3b`). The prompt supplies only retrieved passages and asks for a structured answer with 1-based citation references and an abstention flag.

The API validates the response schema and filters citation numbers against the retrieved passage list. If no evidence is retrieved, or the model does not return a valid source citation for a non-abstaining answer, DocuMind withholds the answer. This validation prevents invalid source IDs; it does not prove that every generated statement is factually supported, so answer faithfulness still needs evaluation.

## Evaluation

The labelled retrieval benchmark endpoint reports:

- Precision@k
- Recall@k
- Mean reciprocal rank (MRR)
- Normalized discounted cumulative gain (nDCG@k)

Each benchmark case includes a query and one or more relevant chunk IDs. The API returns per-case scores and macro-averaged results. These metrics measure retrieval ordering against labelled evidence; they do not measure answer truthfulness or replace human review.

## Provider, network, and privacy boundary

Keyword search works without an AI provider. Optional embeddings and answer generation use a locally running Ollama instance at a configurable base URL. The defaults are `nomic-embed-text` for embeddings and `qwen2.5:3b` for chat. The Ollama settings are commented out in `.env.example`, so no model service is contacted by default.

The API binds to `127.0.0.1` by default. The project has no authentication, authorization, or multi-tenant isolation, so it must not be exposed directly to a LAN or the public internet. Any deployment that needs network access must first add an authentication and authorization layer plus appropriate reverse-proxy, rate-limit, and upload controls, then explicitly configure its host binding.

When enabled, document chunks and search questions are sent only to the configured local Ollama endpoint. OCR is also local: when enabled, the API launches the configured OCRmyPDF executable on the machine running the API; documents are not uploaded to a cloud OCR provider. The OCR executable must be trusted and installed locally. The embedding model name is stored with each vector, and semantic retrieval filters to the active model so incompatible embedding spaces are not mixed. A reindex endpoint regenerates stale or missing vectors when the configured model changes. No hosted AI API key or paid service is required by the local setup. Development should use public or synthetic sample documents rather than sensitive files.

## Database schema

The API initializes idempotent document and chunk tables, a PostgreSQL GIN full-text index, and a pgvector HNSW cosine index. Chunk records cascade-delete with their parent document. The GitHub Actions workflow runs schema and full-text integration checks against a PostgreSQL 17 + pgvector service.
