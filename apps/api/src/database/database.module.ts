import { Global, Module } from "@nestjs/common";
import { Pool } from "pg";

export const DATABASE_POOL = Symbol("DATABASE_POOL");

@Global()
@Module({
  providers: [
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
