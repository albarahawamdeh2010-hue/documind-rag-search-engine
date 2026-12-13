import { Module } from "@nestjs/common";
import { DatabaseModule } from "./database/database.module";
import { HealthModule } from "./health/health.module";
import { DocumentsModule } from "./documents/documents.module";

@Module({
  imports: [DatabaseModule, HealthModule, DocumentsModule],
})
export class AppModule {}
