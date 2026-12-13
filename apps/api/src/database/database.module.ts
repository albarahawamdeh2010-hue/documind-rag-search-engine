import { Global, Module } from "@nestjs/common";
import { Pool } from "pg";
import { DatabaseSchemaService } from "./database-schema.service.js";
import { DATABASE_POOL } from "./database.tokens.js";


@Global()
@Module({
  providers: [
    DatabaseSchemaService,
    {
      provide: DATABASE_POOL,
      useFactory: (): Pool | null => {
        const connectionString = process.env.DATABASE_URL;
        return connectionString
          ? new Pool({ connectionString, max: 5 })
          : null;
      },
    },
  ],
  exports: [DATABASE_POOL],
})
export class DatabaseModule {}
