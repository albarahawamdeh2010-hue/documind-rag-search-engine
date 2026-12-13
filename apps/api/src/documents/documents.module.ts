import { Module } from "@nestjs/common";
import { DocumentsController } from "./documents.controller.js";
import { DocumentsService } from "./documents.service.js";
import { OllamaEmbeddingService } from "../ai/ollama-embedding.service.js";

@Module({
  controllers: [DocumentsController],
  providers: [DocumentsService, OllamaEmbeddingService],
})
export class DocumentsModule {}
