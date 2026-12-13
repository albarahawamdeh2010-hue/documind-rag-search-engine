import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import type { Pool } from "pg";
import { DATABASE_POOL } from "./database.tokens.js";

@Injectable()
export class DatabaseSchemaService implements OnModuleInit, OnModuleDestroy {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool | null) {}

  async onModuleInit(): Promise<void> {
    if (!this.pool) return;

    await this.pool.query(`
      CREATE EXTENSION IF NOT EXISTS vector;

      CREATE TABLE IF NOT EXISTS documents (
        id UUID PRIMARY KEY,
        original_name TEXT NOT NULL,
        stored_name TEXT NOT NULL UNIQUE,
        mime_type TEXT NOT NULL,
        size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
        extracted_text TEXT NOT NULL,
        extracted_pages JSONB NOT NULL DEFAULT '[]'::jsonb,
        page_count INTEGER,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE documents
        ADD COLUMN IF NOT EXISTS extracted_pages JSONB NOT NULL DEFAULT '[]'::jsonb;

      CREATE INDEX IF NOT EXISTS documents_created_at_idx
        ON documents (created_at DESC);

      CREATE TABLE IF NOT EXISTS document_chunks (
        id UUID PRIMARY KEY,
        document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        chunk_index INTEGER NOT NULL CHECK (chunk_index >= 0),
        page_number INTEGER CHECK (page_number IS NULL OR page_number > 0),
        start_offset INTEGER NOT NULL CHECK (start_offset >= 0),
        end_offset INTEGER NOT NULL CHECK (end_offset >= start_offset),
        token_count INTEGER NOT NULL CHECK (token_count > 0),
        content TEXT NOT NULL,
        search_vector TSVECTOR GENERATED ALWAYS AS (to_tsvector('english', content)) STORED,
        embedding VECTOR(768),
        embedding_model TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (document_id, chunk_index)
      );

      ALTER TABLE document_chunks
        ADD COLUMN IF NOT EXISTS embedding_model TEXT;

      CREATE INDEX IF NOT EXISTS document_chunks_document_idx
        ON document_chunks (document_id, chunk_index);
      CREATE INDEX IF NOT EXISTS document_chunks_search_idx
        ON document_chunks USING GIN (search_vector);
      CREATE INDEX IF NOT EXISTS document_chunks_embedding_idx
        ON document_chunks USING hnsw (embedding vector_cosine_ops)
        WHERE embedding IS NOT NULL;
    `);
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool?.end();
  }
}
