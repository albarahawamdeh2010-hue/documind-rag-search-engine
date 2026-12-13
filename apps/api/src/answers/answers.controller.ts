import { BadRequestException, Body, Controller, Inject, Post } from "@nestjs/common";
import { AnswersService } from "./answers.service.js";

type AnswerBody = {
  question?: unknown;
  limit?: unknown;
};

@Controller("answers")
export class AnswersController {
  constructor(@Inject(AnswersService) private readonly answersService: AnswersService) {}

  @Post()
  async answer(@Body() body: AnswerBody) {
    if (!body || typeof body.question !== "string") {
      throw new BadRequestException("A question is required.");
    }
    const limit = body.limit === undefined ? 8 : body.limit;
    if (typeof limit !== "number") {
      throw new BadRequestException("Passage limit must be a number.");
    }
    return this.answersService.answer(body.question, limit);
  }
}
