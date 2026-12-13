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
import { DATABASE_POOL } from "../database/database.module";
import { extractDocument } from "./document-extractor";
import type { DocumentSummary, StoredDocumentRow } from "./document.types";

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

    try {
      if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
        throw new BadRequestException("The file must be between 1 byte and 10 MB.");
      }

      const extracted = await extractDocument(file.path, file.mimetype);
      const id = randomUUID();
      const result = await this.pool.query<StoredDocumentRow>(
        `INSERT INTO documents
          (id, original_name, stored_name, mime_type, size_bytes, extracted_text, page_count)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, original_name, mime_type, size_bytes, page_count, created_at`,
        [
          id,
          file.originalname,
          file.filename,
          file.mimetype,
          file.size,
          extracted.text,
          extracted.pageCount,
        ],
      );

      return this.toSummary(result.rows[0]);
    } catch (error) {
      await unlink(file.path).catch(() => undefined);
      if (error instanceof BadRequestException) throw error;
      if (error instanceof Error && /valid PDF|extractable text|no text|UTF-8|plain-text|Only PDF/.test(error.message)) {
        throw new BadRequestException(error.message);
      }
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
      createdAt: new Date(row.created_at).toISOString(),
    };
  }
}

export async function ensureUploadDirectory(): Promise<void> {
  const apiDirectory = existsSync(resolve(process.cwd(), "apps/api"))
    ? resolve(process.cwd(), "apps/api")
    : process.cwd();
  const directory = resolve(
    process.env.UPLOAD_DIR ?? resolve(apiDirectory, "../../uploads"),
  );
  await mkdir(directory, { recursive: true });
}
