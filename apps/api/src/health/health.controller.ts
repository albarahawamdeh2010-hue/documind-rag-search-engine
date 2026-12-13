import { Controller, Get, Inject } from "@nestjs/common";
import type { Pool } from "pg";
import { DATABASE_POOL } from "../database/database.tokens.js";

@Controller("health")
export class HealthController {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: Pool | null,
  ) {}

  @Get()
  async getHealth(): Promise<{
    status: "ok" | "degraded";
    database: "connected" | "not_configured" | "unavailable";
    timestamp: string;
  }> {
    let database: "connected" | "not_configured" | "unavailable" =
      "not_configured";

    if (this.pool) {
      try {
        await this.pool.query("SELECT 1");
        database = "connected";
      } catch {
        database = "unavailable";
      }
    }

    return {
      status: database === "unavailable" ? "degraded" : "ok",
      database,
      timestamp: new Date().toISOString(),
    };
  }
}
