import { Injectable, ServiceUnavailableException } from "@nestjs/common";

export const EMBEDDING_DIMENSIONS = 768;
const DEFAULT_EMBEDDING_MODEL = "nomic-embed-text";

type OllamaEmbedResponse = {
  embeddings?: number[][];
};

@Injectable()
export class OllamaEmbeddingService {
  isConfigured(): boolean {
    return Boolean(process.env.OLLAMA_BASE_URL?.trim());
  }

  getModelName(): string {
    return process.env.OLLAMA_EMBEDDING_MODEL?.trim() || DEFAULT_EMBEDDING_MODEL;
  }

  async embedTexts(texts: string[]): Promise<number[][] | null> {
    if (texts.length === 0) return [];
    const baseUrl = process.env.OLLAMA_BASE_URL?.trim().replace(/\/+$/, "");
    if (!baseUrl) return null;

    const model = this.getModelName();
    let response: Response;
    try {
      response = await fetch(`${baseUrl}/api/embed`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model, input: texts, truncate: true }),
        signal: AbortSignal.timeout(60_000),
      });
    } catch (error) {
      throw new ServiceUnavailableException(
        error instanceof Error
          ? `Local embedding service is unavailable: ${error.message}`
          : "Local embedding service is unavailable.",
      );
    }

    if (!response.ok) {
      throw new ServiceUnavailableException(
        `Local embedding service returned HTTP ${response.status}.`,
      );
    }

    const payload = (await response.json()) as OllamaEmbedResponse;
    const embeddings = payload.embeddings;
    if (!Array.isArray(embeddings) || embeddings.length !== texts.length) {
      throw new ServiceUnavailableException(
        "Local embedding service returned an unexpected number of vectors.",
      );
    }

    for (const vector of embeddings) {
      if (
        !Array.isArray(vector) ||
        vector.length !== EMBEDDING_DIMENSIONS ||
        vector.some((value) => !Number.isFinite(value))
      ) {
        throw new ServiceUnavailableException(
          `Embedding model must return ${EMBEDDING_DIMENSIONS} finite numeric dimensions. Use the configured nomic-embed-text model or change the database vector schema deliberately.`,
        );
      }
    }

    return embeddings;
  }
}
