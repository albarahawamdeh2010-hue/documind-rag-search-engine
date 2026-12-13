import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import type { Pool } from "pg";
import { DATABASE_POOL } from "./database.tokens.js";

@Injectable()
export class DatabaseSchemaService implements OnModuleInit, OnModuleDestroy {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool | null) {}

  async onModuleInit(): Promise<void> {
    if (!this.pool) return;

    await this.pool.query(`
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
    `);
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool?.end();
  }
}
