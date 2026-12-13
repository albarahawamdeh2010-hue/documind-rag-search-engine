import {
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { Pool } from "pg";
import { DATABASE_POOL } from "../database/database.tokens.js";

export type SearchResult = {
  chunkId: string;
  documentId: string;
  documentName: string;
  pageNumber: number | null;
  startOffset: number;
  endOffset: number;
  tokenCount: number;
  snippet: string;
  score: number;
};

type SearchRow = {
  chunk_id: string;
  document_id: string;
  document_name: string;
  page_number: number | null;
  start_offset: number;
  end_offset: number;
  token_count: number;
  snippet: string;
  score: number | string;
};

@Injectable()
export class SearchService {
  constructor(@Inject(DATABASE_POOL) private readonly pool: Pool | null) {}

  async search(rawQuery: string, rawLimit = 8): Promise<SearchResult[]> {
    const query = rawQuery.trim();
    if (query.length < 2 || query.length > 1000) {
      throw new BadRequestException("Search queries must be between 2 and 1,000 characters.");
    }
    if (!Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > 20) {
      throw new BadRequestException("Search result limit must be an integer from 1 to 20.");
    }
    if (!this.pool) {
      throw new ServiceUnavailableException("Search is unavailable because the database is not configured.");
    }

    const result = await this.pool.query<SearchRow>(
      `SELECT
         c.id AS chunk_id,
         d.id AS document_id,
         d.original_name AS document_name,
         c.page_number,
         c.start_offset,
         c.end_offset,
         c.token_count,
         ts_headline(
           'english',
           c.content,
           websearch_to_tsquery('english', $1),
           'MaxWords=48, MinWords=16, ShortWord=2'
         ) AS snippet,
         ts_rank_cd(c.search_vector, websearch_to_tsquery('english', $1)) AS score
       FROM document_chunks c
       INNER JOIN documents d ON d.id = c.document_id
       WHERE c.search_vector @@ websearch_to_tsquery('english', $1)
       ORDER BY score DESC, c.created_at DESC
       LIMIT $2`,
      [query, rawLimit],
    );

    return result.rows.map((row) => ({
      chunkId: row.chunk_id,
      documentId: row.document_id,
      documentName: row.document_name,
      pageNumber: row.page_number,
      startOffset: row.start_offset,
      endOffset: row.end_offset,
      tokenCount: row.token_count,
      snippet: row.snippet,
      score: Number(row.score),
    }));
  }
}
