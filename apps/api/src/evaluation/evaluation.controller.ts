import { BadRequestException, Body, Controller, Inject, Post } from "@nestjs/common";
import { EvaluationService, type AnswerEvaluationCase, type RetrievalEvaluationCase } from "./evaluation.service.js";

type EvaluationBody = {
  cases?: unknown;
  k?: unknown;
};

@Controller("evaluations")
export class EvaluationController {
  constructor(@Inject(EvaluationService) private readonly evaluationService: EvaluationService) {}

  @Post("retrieval")
  async evaluate(@Body() body: EvaluationBody) {
    if (!body || !Array.isArray(body.cases)) {
      throw new BadRequestException("An array of labelled evaluation cases is required.");
    }
    const k = body.k === undefined ? 5 : body.k;
    if (typeof k !== "number") {
      throw new BadRequestException("Evaluation k must be a number.");
    }
    return this.evaluationService.evaluateRetrieval(
      body.cases as RetrievalEvaluationCase[],
      k,
    );
  }
  @Post("answers")
  evaluateAnswers(@Body() body: { cases?: unknown }) {
    if (!body || !Array.isArray(body.cases)) {
      throw new BadRequestException("An array of labelled answer evaluation cases is required.");
    }
    return this.evaluationService.evaluateAnswers(body.cases as AnswerEvaluationCase[]);
  }
}
