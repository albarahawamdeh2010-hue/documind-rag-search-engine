import { BadRequestException, Injectable } from "@nestjs/common";
import { SearchService } from "../search/search.service.js";
import { averageMetrics, evaluateRanking } from "./evaluation-metrics.js";

export type RetrievalEvaluationCase = {
  query: string;
  relevantChunkIds: string[];
};

@Injectable()
export class EvaluationService {
  constructor(private readonly searchService: SearchService) {}

  async evaluateRetrieval(cases: RetrievalEvaluationCase[], k = 5) {
    if (!Array.isArray(cases) || cases.length < 1 || cases.length > 100) {
      throw new BadRequestException("Provide between 1 and 100 evaluation cases.");
    }
    if (!Number.isInteger(k) || k < 1 || k > 20) {
      throw new BadRequestException("Evaluation k must be an integer from 1 to 20.");
    }

    const evaluated = [];
    for (const [index, evaluationCase] of cases.entries()) {
      if (
        typeof evaluationCase?.query !== "string" ||
        evaluationCase.query.trim().length < 2 ||
        evaluationCase.query.length > 1000 ||
        !Array.isArray(evaluationCase.relevantChunkIds) ||
        evaluationCase.relevantChunkIds.length === 0 ||
        evaluationCase.relevantChunkIds.some((id) => typeof id !== "string" || id.length === 0)
      ) {
        throw new BadRequestException(`Evaluation case ${index + 1} is invalid.`);
      }

      const results = await this.searchService.search(evaluationCase.query, k);
      const metrics = evaluateRanking(
        results.map((result) => result.chunkId),
        evaluationCase.relevantChunkIds,
        k,
      );
      evaluated.push({
        query: evaluationCase.query,
        metrics,
        retrievedChunkIds: results.map((result) => result.chunkId),
      });
    }

    return {
      retrievalMode: this.searchService.isHybridSearchConfigured() ? "hybrid" : "keyword",
      k,
      aggregate: averageMetrics(evaluated.map((item) => item.metrics)),
      cases: evaluated,
    };
  }
}
