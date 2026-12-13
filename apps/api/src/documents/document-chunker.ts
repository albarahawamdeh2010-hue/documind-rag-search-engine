import type { ExtractedPage } from "./document-extractor.js";

export type DocumentChunk = {
  chunkIndex: number;
  pageNumber: number | null;
  startOffset: number;
  endOffset: number;
  tokenCount: number;
  content: string;
};

export type ChunkingOptions = {
  maxWords?: number;
  overlapWords?: number;
};

const DEFAULT_MAX_WORDS = 500;
const DEFAULT_OVERLAP_WORDS = 80;

/**
 * Splits extracted document text into overlapping, provenance-aware chunks.
 * Offsets are zero-based character offsets within the source page (or TXT body).
 * Word counts are an inexpensive token-count approximation, not model tokenization.
 */
export function chunkDocument(
  text: string,
  pages: ExtractedPage[],
  options: ChunkingOptions = {},
): DocumentChunk[] {
  const maxWords = options.maxWords ?? DEFAULT_MAX_WORDS;
  const overlapWords = options.overlapWords ?? DEFAULT_OVERLAP_WORDS;

  if (!Number.isInteger(maxWords) || maxWords < 1) {
    throw new Error("maxWords must be a positive integer.");
  }
  if (
    !Number.isInteger(overlapWords) ||
    overlapWords < 0 ||
    overlapWords >= maxWords
  ) {
    throw new Error("overlapWords must be an integer from 0 up to maxWords - 1.");
  }

  const sources: Array<{ pageNumber: number | null; text: string }> =
    pages.length > 0
      ? pages.map((page) => ({
          pageNumber: page.pageNumber,
          text: page.text,
        }))
      : [{ pageNumber: null, text }];

  const chunks: DocumentChunk[] = [];

  for (const source of sources) {
    const words = Array.from(source.text.matchAll(/\S+/g));
    let startWord = 0;

    while (startWord < words.length) {
      const endWord = Math.min(startWord + maxWords, words.length);
      const first = words[startWord];
      const last = words[endWord - 1];

      if (!first || !last || first.index === undefined) break;

      const startOffset = first.index;
      const endOffset = last.index + last[0].length;
      const content = source.text.slice(startOffset, endOffset);

      chunks.push({
        chunkIndex: chunks.length,
        pageNumber: source.pageNumber,
        startOffset,
        endOffset,
        tokenCount: endWord - startWord,
        content,
      });

      if (endWord === words.length) break;
      startWord = endWord - overlapWords;
    }
  }

  return chunks;
}
