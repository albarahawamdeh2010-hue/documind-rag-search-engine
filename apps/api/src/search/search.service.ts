import {
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { Pool } from "pg";
import { DATABASE_POOL } from "../database/database.tokens.js";
import { OllamaEmbeddingService } from "../ai/ollama-embedding.service.js";

export type SearchResult = {
  chunkId: string;
  documentId: string;
  documentName: string;
  pageNumber: number | null;
  startOffset: number;
  endOffset: number;
  tokenCount: number;
  snippet: string;
  content: string;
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
  content: string;
  score: number | string;
};

@Injectable()
export class SearchService {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: Pool | null,
    @Inject(OllamaEmbeddingService) private readonly embeddingService: OllamaEmbeddingService = new OllamaEmbeddingService(),
  ) {}

  isHybridSearchConfigured(): boolean {
    return this.embeddingService.isConfigured();
  }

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

    const vectors = await this.embeddingService.embedTexts([query]);
    const queryVector = vectors?.[0];
    const result = queryVector
      ? await this.hybridSearch(query, rawLimit, queryVector)
      : await this.keywordSearch(query, rawLimit);

    return result.rows.map((row) => ({
      chunkId: row.chunk_id,
      documentId: row.document_id,
      documentName: row.document_name,
      pageNumber: row.page_number,
      startOffset: row.start_offset,
      endOffset: row.end_offset,
      tokenCount: row.token_count,
      snippet: row.snippet,
      content: row.content,
      score: Number(row.score),
    }));
  }

  private keywordSearch(query: string, limit: number) {
    return this.pool!.query<SearchRow>(
      `SELECT
         c.id AS chunk_id,
         d.id AS document_id,
         d.original_name AS document_name,
         c.page_number,
         c.start_offset,
         c.end_offset,
         c.token_count,
         c.content,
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
      [query, limit],
    );
  }

  private hybridSearch(query: string, limit: number, embedding: number[]) {
    const vector = `[${embedding.join(",")}]`;
    return this.pool!.query<SearchRow>(
      `WITH lexical AS (
         SELECT
           c.id AS chunk_id,
           ROW_NUMBER() OVER (
             ORDER BY ts_rank_cd(c.search_vector, websearch_to_tsquery('english', $1)) DESC,
                      c.created_at DESC
           ) AS position
         FROM document_chunks c
         WHERE c.search_vector @@ websearch_to_tsquery('english', $1)
         ORDER BY position
         LIMIT $2
       ),
       semantic AS (
         SELECT
           c.id AS chunk_id,
           ROW_NUMBER() OVER (ORDER BY c.embedding <=> $3::vector ASC) AS position
         FROM document_chunks c
         WHERE c.embedding IS NOT NULL AND c.embedding_model = $4
         ORDER BY c.embedding <=> $3::vector ASC
         LIMIT $2
       ),
       candidates AS (
         SELECT chunk_id, 1.0 / (60 + position) AS partial_score FROM lexical
         UNION ALL
         SELECT chunk_id, 1.0 / (60 + position) AS partial_score FROM semantic
       ),
       fused AS (
         SELECT chunk_id, SUM(partial_score) AS score
         FROM candidates
         GROUP BY chunk_id
       )
       SELECT
         c.id AS chunk_id,
         d.id AS document_id,
         d.original_name AS document_name,
         c.page_number,
         c.start_offset,
         c.end_offset,
         c.token_count,
         c.content,
         ts_headline(
           'english',
           c.content,
           websearch_to_tsquery('english', $1),
           'MaxWords=48, MinWords=16, ShortWord=2'
         ) AS snippet,
         fused.score
       FROM fused
       INNER JOIN document_chunks c ON c.id = fused.chunk_id
       INNER JOIN documents d ON d.id = c.document_id
       ORDER BY fused.score DESC, c.created_at DESC
       LIMIT $2`,
      [query, limit, vector, this.embeddingService.getModelName()],
    );
  }
}
