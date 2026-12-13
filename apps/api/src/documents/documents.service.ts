import {
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, unlink } from "node:fs/promises";
import { resolve } from "node:path";
import type { Pool } from "pg";
import { DATABASE_POOL } from "../database/database.tokens.js";
import { extractDocument } from "./document-extractor.js";
import type { DocumentSummary, StoredDocumentRow } from "./document.types.js";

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
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool | null) {}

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

    try {
      const result = await this.pool.query<StoredDocumentRow>(
        `INSERT INTO documents
          (id, original_name, stored_name, mime_type, size_bytes, extracted_text, extracted_pages, page_count)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id, original_name, mime_type, size_bytes, page_count, created_at`,
        [
          randomUUID(),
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
      return this.toSummary(savedDocument);
    } catch (error) {
      await unlink(file.path).catch(() => undefined);
      throw error;
    }
  }

  async listDocuments(): Promise<DocumentSummary[]> {
    if (!this.pool) {
      throw new ServiceUnavailableException("Database is not configured.");
    }
    const result = await this.pool.query<StoredDocumentRow>(
      `SELECT id, original_name, mime_type, size_bytes, page_count, created_at
       FROM documents ORDER BY created_at DESC LIMIT 100`,
    );
    return result.rows.map((row) => this.toSummary(row));
  }

  private toSummary(row: StoredDocumentRow): DocumentSummary {
    return {
      id: row.id,
      originalName: row.original_name,
      mimeType: row.mime_type,
      sizeBytes: Number(row.size_bytes),
      pageCount: row.page_count,
      createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at).toISOString(),
    };
  }
}

export async function ensureUploadDirectory(): Promise<void> {
  await mkdir(getUploadDirectory(), { recursive: true });
}
