import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import { SearchService } from "../search/search.service.js";
import { OllamaChatService } from "../ai/ollama-chat.service.js";

@Injectable()
export class AnswersService {
  constructor(
    @Inject(SearchService) private readonly searchService: SearchService,
    @Inject(OllamaChatService) private readonly chatService: OllamaChatService,
  ) {}

  async answer(question: string, limit = 8) {
    const normalized = question.trim();
    if (normalized.length < 2 || normalized.length > 1000) {
      throw new BadRequestException("Questions must be between 2 and 1,000 characters.");
    }

    const passages = await this.searchService.search(normalized, limit);
    const retrievalMode = this.searchService.isHybridSearchConfigured()
      ? "hybrid"
      : "keyword";

    if (passages.length === 0) {
      return {
        answer: "I couldn't find relevant passages in the indexed documents, so I don't have enough evidence to answer.",
        abstained: true,
        retrievalMode,
        citations: [],
      };
    }

    const generated = await this.chatService.generateAnswer(normalized, passages);
    const citations = generated.citationNumbers.map((number) => {
      const passage = passages[number - 1]!;
      return {
        number,
        chunkId: passage.chunkId,
        documentId: passage.documentId,
        documentName: passage.documentName,
        pageNumber: passage.pageNumber,
        startOffset: passage.startOffset,
        endOffset: passage.endOffset,
        excerpt: passage.content,
      };
    });

    const abstained = generated.abstained || citations.length === 0;
    return {
      answer: abstained && citations.length === 0 && !generated.abstained
        ? "The model did not provide a verifiable source citation, so DocuMind is withholding the answer."
        : generated.answer,
      abstained,
      retrievalMode,
      citations: abstained ? [] : citations,
    };
  }
}
