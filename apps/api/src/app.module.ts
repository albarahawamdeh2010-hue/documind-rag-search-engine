import { Module } from "@nestjs/common";
import { DatabaseModule } from "./database/database.module.js";
import { HealthModule } from "./health/health.module.js";
import { DocumentsModule } from "./documents/documents.module.js";
import { SearchModule } from "./search/search.module.js";
import { AnswersModule } from "./answers/answers.module.js";
import { EvaluationModule } from "./evaluation/evaluation.module.js";

@Module({
  imports: [DatabaseModule, HealthModule, DocumentsModule, SearchModule, AnswersModule, EvaluationModule],
})
export class AppModule {}
