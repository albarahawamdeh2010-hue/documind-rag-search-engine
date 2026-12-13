import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, unlink } from "node:fs/promises";
import { resolve } from "node:path";
import type { Pool, PoolClient } from "pg";
import { DATABASE_POOL } from "../database/database.tokens.js";
import { chunkDocument } from "./document-chunker.js";
import { extractDocument } from "./document-extractor.js";
import type { DocumentSummary, StoredDocumentRow } from "./document.types.js";
import { OllamaEmbeddingService } from "../ai/ollama-embedding.service.js";

const MAX_FILE_BYTES = 10 * 1024 * 1024;

function getUploadDirectory(): string {
  const apiDirectory = existsSync(resolve(process.cwd(), "apps/api"))
    ? resolve(process.cwd(), "apps/api")
    : process.cwd();
  return resolve(
    process.env.UPLOAD_DIR ?? resolve(apiDirectory, "../../uploads"),
  );
}

@Injectable()
export class DocumentsService {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: Pool | null,
    @Inject(OllamaEmbeddingService) private readonly embeddingService: OllamaEmbeddingService,
  ) {}

  async saveUpload(file: Express.Multer.File): Promise<DocumentSummary> {
    if (!this.pool) {
      await unlink(file.path).catch(() => undefined);
      throw new ServiceUnavailableException(
        "Document storage is unavailable because the database is not configured.",
      );
    }

    if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
      await unlink(file.path).catch(() => undefined);
      throw new BadRequestException("The file must be between 1 byte and 10 MB.");
    }

    let extracted;
    try {
      extracted = await extractDocument(file.path, file.mimetype);
    } catch (error) {
      await unlink(file.path).catch(() => undefined);
      throw new BadRequestException(
        error instanceof Error ? error.message : "The document could not be read.",
      );
    }

    const chunks = chunkDocument(extracted.text, extracted.pages);
    let embeddings: number[][] | null = null;
    try {
      if (this.embeddingService.isConfigured()) {
        embeddings = [];
        for (let offset = 0; offset < chunks.length; offset += 32) {
          const batch = chunks.slice(offset, offset + 32);
          const vectors = await this.embeddingService.embedTexts(batch.map((chunk) => chunk.content));
          if (!vectors) throw new Error("Embedding provider configuration changed during indexing.");
          embeddings.push(...vectors);
        }
      }
    } catch (error) {
      await unlink(file.path).catch(() => undefined);
      throw error;
    }
    const embeddingModel = embeddings ? this.embeddingService.getModelName() : null;
    const documentId = randomUUID();
    let client: PoolClient | undefined;

    try {
      client = await this.pool.connect();
      await client.query("BEGIN");

      const result = await client.query<StoredDocumentRow>(
        `INSERT INTO documents
          (id, original_name, stored_name, mime_type, size_bytes, extracted_text, extracted_pages, page_count)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id, original_name, mime_type, size_bytes, page_count, created_at`,
        [
          documentId,
          file.originalname,
          file.filename,
          file.mimetype,
          file.size,
          extracted.text,
          JSON.stringify(extracted.pages),
          extracted.pageCount,
        ],
      );

      const savedDocument = result.rows[0];
      if (!savedDocument) {
        throw new Error("The database did not return the saved document.");
      }

      for (const chunk of chunks) {
        await client.query(
          `INSERT INTO document_chunks
            (id, document_id, chunk_index, page_number, start_offset, end_offset, token_count, content, embedding, embedding_model)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::vector, $10)`,
          [
            randomUUID(),
            documentId,
            chunk.chunkIndex,
            chunk.pageNumber,
            chunk.startOffset,
            chunk.endOffset,
            chunk.tokenCount,
            chunk.content,
            embeddings?.[chunk.chunkIndex]
              ? `[${embeddings[chunk.chunkIndex]!.join(",")}]`
              : null,
            embeddingModel,
          ],
        );
      }

      await client.query("COMMIT");
      return this.toSummary(savedDocument, chunks.length);
    } catch (error) {
      if (client) await client.query("ROLLBACK").catch(() => undefined);
      await unlink(file.path).catch(() => undefined);
      throw error;
    } finally {
      client?.release();
    }
  }

  async deleteDocument(documentId: string) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(documentId)) {
      throw new BadRequestException("Document ID must be a valid UUID.");
    }
    if (!this.pool) {
      throw new ServiceUnavailableException("Database is not configured.");
    }

    const lookup = await this.pool.query<{ stored_name: string }>(
      "SELECT stored_name FROM documents WHERE id = $1",
      [documentId],
    );
    const storedName = lookup.rows[0]?.stored_name;
    if (!storedName) throw new NotFoundException("Document was not found.");
    if (!/^[0-9a-f-]{36}\.(pdf|txt)$/i.test(storedName)) {
      throw new BadRequestException("Stored document path failed safety validation.");
    }

    await this.pool.query("DELETE FROM documents WHERE id = $1", [documentId]);
    let originalFileRemoved = true;
    try {
      await unlink(resolve(getUploadDirectory(), storedName));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        originalFileRemoved = false;
      }
    }
    return { documentId, deleted: true, originalFileRemoved };
  }

  async reindexDocument(documentId: string) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(documentId)) {
      throw new BadRequestException("Document ID must be a valid UUID.");
    }
    if (!this.pool) {
      throw new ServiceUnavailableException("Database is not configured.");
    }
    if (!this.embeddingService.isConfigured()) {
      throw new ServiceUnavailableException("Configure local Ollama before generating embeddings.");
    }

    const model = this.embeddingService.getModelName();
    const existing = await this.pool.query<{ id: string; content: string }>(
      `SELECT id, content FROM document_chunks
       WHERE document_id = $1
         AND (embedding IS NULL OR embedding_model IS DISTINCT FROM $2)
       ORDER BY chunk_index ASC`,
      [documentId, model],
    );

    if (existing.rows.length === 0) {
      const document = await this.pool.query(
        "SELECT 1 FROM documents WHERE id = $1",
        [documentId],
      );
      if (document.rowCount === 0) throw new NotFoundException("Document was not found.");
      return { documentId, model, indexedChunks: 0 };
    }

    const vectors: number[][] = [];
    for (let offset = 0; offset < existing.rows.length; offset += 32) {
      const batch = existing.rows.slice(offset, offset + 32);
      const embedded = await this.embeddingService.embedTexts(batch.map((chunk) => chunk.content));
      if (!embedded) {
        throw new ServiceUnavailableException("Local embedding provider is no longer configured.");
      }
      vectors.push(...embedded);
    }

    let client: PoolClient | undefined;
    try {
      client = await this.pool.connect();
      await client.query("BEGIN");
      for (const [index, chunk] of existing.rows.entries()) {
        const vector = vectors[index];
        if (!vector) throw new Error("Embedding provider returned an incomplete vector batch.");
        await client.query(
          `UPDATE document_chunks
           SET embedding = $1::vector, embedding_model = $2
           WHERE id = $3 AND document_id = $4`,
          [`[${vector.join(",")}]`, model, chunk.id, documentId],
        );
      }
      await client.query("COMMIT");
      return { documentId, model, indexedChunks: existing.rows.length };
    } catch (error) {
      if (client) await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client?.release();
    }
  }

  async listChunks(documentId: string) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(documentId)) {
      throw new BadRequestException("Document ID must be a valid UUID.");
    }
    if (!this.pool) {
      throw new ServiceUnavailableException("Database is not configured.");
    }

    const result = await this.pool.query<{
      id: string;
      chunk_index: number;
      page_number: number | null;
      start_offset: number;
      end_offset: number;
      token_count: number;
      content: string;
    }>(
      `SELECT c.id, c.chunk_index, c.page_number, c.start_offset,
              c.end_offset, c.token_count, c.content
       FROM document_chunks c
       INNER JOIN documents d ON d.id = c.document_id
       WHERE d.id = $1
       ORDER BY c.chunk_index ASC`,
      [documentId],
    );
    if (result.rows.length === 0) {
      const document = await this.pool.query(
        "SELECT 1 FROM documents WHERE id = $1",
        [documentId],
      );
      if (document.rowCount === 0) {
        throw new NotFoundException("Document was not found.");
      }
    }
    return result.rows.map((row) => ({
      id: row.id,
      chunkIndex: row.chunk_index,
      pageNumber: row.page_number,
      startOffset: row.start_offset,
      endOffset: row.end_offset,
      tokenCount: row.token_count,
      content: row.content,
    }));
  }

  async listDocuments(): Promise<DocumentSummary[]> {
    if (!this.pool) {
      throw new ServiceUnavailableException("Database is not configured.");
    }
    const result = await this.pool.query<StoredDocumentRow>(
      `SELECT d.id, d.original_name, d.mime_type, d.size_bytes, d.page_count,
              d.created_at, COUNT(c.id)::int AS chunk_count
       FROM documents d
       LEFT JOIN document_chunks c ON c.document_id = d.id
       GROUP BY d.id
       ORDER BY d.created_at DESC
       LIMIT 100`,
    );
    return result.rows.map((row) => this.toSummary(row, Number(row.chunk_count ?? 0)));
  }

  private toSummary(row: StoredDocumentRow, chunkCount: number): DocumentSummary {
    return {
      id: row.id,
      originalName: row.original_name,
      mimeType: row.mime_type,
      sizeBytes: Number(row.size_bytes),
      pageCount: row.page_count,
      chunkCount,
      createdAt:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : new Date(row.created_at).toISOString(),
    };
  }
}

export async function ensureUploadDirectory(): Promise<void> {
  await mkdir(getUploadDirectory(), { recursive: true });
}
