export type DocumentSummary = {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  pageCount: number | null;
  chunkCount: number;
  createdAt: string;
};

export type StoredDocumentRow = {
  id: string;
  original_name: string;
  mime_type: string;
  size_bytes: string | number;
  page_count: number | null;
  chunk_count?: string | number;
  created_at: Date | string;
};
