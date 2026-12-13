import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import testCase from "node:test";
import { Pool } from "pg";
import { DatabaseSchemaService } from "../src/database/database-schema.service.js";

testCase("PostgreSQL schema is idempotent and supports provenance-aware full-text chunks", {
  skip: !process.env.DATABASE_URL,
}, async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const schema = new DatabaseSchemaService(pool);
  const documentId = randomUUID();

  try {
    await schema.onModuleInit();
    await schema.onModuleInit();

    const extension = await pool.query(
      "SELECT extname FROM pg_extension WHERE extname = 'vector'",
    );
    assert.equal(extension.rowCount, 1);
    const modelColumn = await pool.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_name = 'document_chunks' AND column_name = 'embedding_model'`,
    );
    assert.equal(modelColumn.rowCount, 1);

    await pool.query(
      `INSERT INTO documents
        (id, original_name, stored_name, mime_type, size_bytes, extracted_text, extracted_pages, page_count)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        documentId,
        "integration-guide.txt",
        `${documentId}.txt`,
        "text/plain",
        45,
        "The deployment policy requires a review before release.",
        "[]",
        null,
      ],
    );

    await pool.query(
      `INSERT INTO document_chunks
        (id, document_id, chunk_index, page_number, start_offset, end_offset, token_count, content, embedding, embedding_model)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::vector, $10)`,
      [
        randomUUID(),
        documentId,
        0,
        null,
        0,
        57,
        9,
        "The deployment policy requires a review before release.",
        `[${Array.from({ length: 768 }, () => 0.1).join(",")}]`,
        "nomic-embed-text",
      ],
    );

    const search = await pool.query(
      `SELECT d.original_name, c.page_number, c.start_offset
       FROM document_chunks c
       JOIN documents d ON d.id = c.document_id
       WHERE c.search_vector @@ websearch_to_tsquery('english', $1)`,
      ["deployment policy"],
    );

    assert.equal(search.rowCount, 1);
    assert.equal(search.rows[0]?.original_name, "integration-guide.txt");
    assert.equal(search.rows[0]?.page_number, null);
    assert.equal(search.rows[0]?.start_offset, 0);

    const nearest = await pool.query(
      `SELECT id FROM document_chunks
       WHERE embedding IS NOT NULL AND embedding_model = $2
       ORDER BY embedding <=> $1::vector
       LIMIT 1`,
      [`[${Array.from({ length: 768 }, () => 0.1).join(",")}]`, "nomic-embed-text"],
    );
    assert.equal(nearest.rowCount, 1);

    const vectorIndex = await pool.query(
      "SELECT indexname FROM pg_indexes WHERE indexname = 'document_chunks_embedding_idx'",
    );
    assert.equal(vectorIndex.rowCount, 1);

    await pool.query("DELETE FROM documents WHERE id = $1", [documentId]);
    const remaining = await pool.query(
      "SELECT COUNT(*)::int AS count FROM document_chunks WHERE document_id = $1",
      [documentId],
    );
    assert.equal(remaining.rows[0]?.count, 0);
  } finally {
    await pool.end();
  }
});
