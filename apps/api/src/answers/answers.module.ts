import { Module } from "@nestjs/common";
import { SearchModule } from "../search/search.module.js";
import { OllamaChatService } from "../ai/ollama-chat.service.js";
import { AnswersController } from "./answers.controller.js";
import { AnswersService } from "./answers.service.js";

@Module({
  imports: [SearchModule],
  controllers: [AnswersController],
  providers: [AnswersService, OllamaChatService],
})
export class AnswersModule {}
