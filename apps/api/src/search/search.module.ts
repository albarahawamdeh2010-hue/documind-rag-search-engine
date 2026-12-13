import { Module } from "@nestjs/common";
import { SearchController } from "./search.controller.js";
import { SearchService } from "./search.service.js";
import { OllamaEmbeddingService } from "../ai/ollama-embedding.service.js";

@Module({
  controllers: [SearchController],
  providers: [SearchService, OllamaEmbeddingService],
  exports: [SearchService],
})
export class SearchModule {}
