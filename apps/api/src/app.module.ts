import { Module } from "@nestjs/common";
import { DatabaseModule } from "./database/database.module.js";
import { HealthModule } from "./health/health.module.js";
import { DocumentsModule } from "./documents/documents.module.js";
import { SearchModule } from "./search/search.module.js";

@Module({
  imports: [DatabaseModule, HealthModule, DocumentsModule, SearchModule],
})
export class AppModule {}
