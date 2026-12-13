import "reflect-metadata";
import dotenv from "dotenv";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module.js";

const rootEnv = resolve(process.cwd(), "../../.env");
dotenv.config({
  path: existsSync(rootEnv) ? rootEnv : resolve(process.cwd(), ".env"),
});

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix("api");
  app.enableCors({
    origin: process.env.WEB_ORIGIN ?? "http://localhost:5173",
  });
  const port = Number(process.env.PORT ?? 3001);
  await app.listen(port, "0.0.0.0");
  console.log(`DocuMind API listening on port ${port}`);
}

void bootstrap();
