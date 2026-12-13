import { Module } from "@nestjs/common";
import { SearchModule } from "../search/search.module.js";
import { EvaluationController } from "./evaluation.controller.js";
import { EvaluationService } from "./evaluation.service.js";

@Module({
  imports: [SearchModule],
  controllers: [EvaluationController],
  providers: [EvaluationService],
})
export class EvaluationModule {}
