import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import type { SearchResult } from "../search/search.service.js";

type OllamaChatResponse = {
  message?: { content?: string };
};

export type GroundedGeneration = {
  answer: string;
  citationNumbers: number[];
  abstained: boolean;
};

@Injectable()
export class OllamaChatService {
  isConfigured(): boolean {
    return Boolean(process.env.OLLAMA_BASE_URL?.trim());
  }

  async generateAnswer(
    question: string,
    passages: SearchResult[],
  ): Promise<GroundedGeneration> {
    const baseUrl = process.env.OLLAMA_BASE_URL?.trim().replace(/\/+$/, "");
    if (!baseUrl) {
      throw new ServiceUnavailableException(
        "Answer generation requires a locally configured Ollama service.",
      );
    }

    const model = process.env.OLLAMA_CHAT_MODEL?.trim() || "qwen2.5:3b";
    const context = passages.map((passage, index) =>
      `[${index + 1}] Document: ${passage.documentName}; page: ${passage.pageNumber ?? "not available"}; chunk: ${passage.chunkId}\n${passage.content}`,
    ).join("\n\n");

    const messages = [
      {
        role: "system",
        content:
          "You are an evidence-grounded document assistant. Use only the supplied passages. Never use outside knowledge to fill gaps. If the passages do not support an answer, set abstained to true and explain that evidence is insufficient. Return valid JSON only with exactly these fields: answer (string), citation_numbers (array of 1-based passage numbers), abstained (boolean). Cite every substantive factual claim using only passage numbers that directly support it. Never invent sources or citation numbers.",
      },
      {
        role: "user",
        content: `Question: ${question}\n\nRetrieved passages:\n${context}\n\nReturn the required JSON object.`,
      },
    ];

    let response: Response;
    try {
      response = await fetch(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model,
          messages,
          stream: false,
          format: "json",
          options: { temperature: 0.1 },
        }),
        signal: AbortSignal.timeout(120_000),
      });
    } catch (error) {
      throw new ServiceUnavailableException(
        error instanceof Error
          ? `Local answer model is unavailable: ${error.message}`
          : "Local answer model is unavailable.",
      );
    }

    if (!response.ok) {
      throw new ServiceUnavailableException(
        `Local answer model returned HTTP ${response.status}.`,
      );
    }

    const payload = (await response.json()) as OllamaChatResponse;
    const raw = payload.message?.content;
    if (typeof raw !== "string" || raw.length === 0) {
      throw new ServiceUnavailableException("Local answer model returned an empty response.");
    }

    let parsed: {
      answer?: unknown;
      citation_numbers?: unknown;
      abstained?: unknown;
    };
    try {
      parsed = JSON.parse(raw) as typeof parsed;
    } catch {
      throw new ServiceUnavailableException("Local answer model did not return valid JSON.");
    }

    if (
      typeof parsed.answer !== "string" ||
      typeof parsed.abstained !== "boolean" ||
      !Array.isArray(parsed.citation_numbers)
    ) {
      throw new ServiceUnavailableException("Local answer model returned an invalid answer schema.");
    }

    const citationNumbers = [...new Set(
      parsed.citation_numbers.filter(
        (value): value is number =>
          Number.isInteger(value) && value >= 1 && value <= passages.length,
      ),
    )];

    return {
      answer: parsed.answer.slice(0, 8000),
      citationNumbers,
      abstained: parsed.abstained,
    };
  }
}
