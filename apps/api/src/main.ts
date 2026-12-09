import "reflect-metadata";

import type { Response } from "express";
import { NestFactory } from "@nestjs/core";
import { ZodValidationPipe } from "nestjs-zod";

import { runMigrations } from "@kan/db/client";
import { createLogger } from "@kan/logger";

import { AppModule } from "./app.module.js";
import { NestPinoLogger } from "./common/logging/nest-pino.logger.js";
import { findMissingEnv } from "./common/required-env.js";
import { db } from "./common/session.util.js";
import { mcpStrategy } from "./modules/mcp/mcp.strategy.js";
import { buildOpenApiDocument } from "./openapi.js";

async function bootstrap() {
  const missing = findMissingEnv(process.env);
  if (missing.length) {
    createLogger("api").fatal(
      { missing },
      "Missing settings; was the API started without the repo's .env? Start it with tooling/windows/start-kan.ps1 or `pnpm with-env`.",
    );
    process.exit(1);
  }

  // ponytail: assumes one api replica starts at a time; add an advisory lock if it scales out
  if (process.env.RUN_MIGRATIONS === "true") await runMigrations(db);

  const app = await NestFactory.create(AppModule, {
    logger: new NestPinoLogger(),
    rawBody: true,
  });
  app.enableShutdownHooks(["SIGINT"]);

  app.enableCors({
    origin:
      process.env.CORS_ORIGIN ??
      process.env.NEXT_PUBLIC_BASE_URL ??
      "http://localhost:3000",
    credentials: true,
  });

  app.useGlobalPipes(new ZodValidationPipe());

  // Served from memory, not disk — openapi.json on disk is produced by the
  // dedicated `pnpm openapi` script (see openapi.generate.ts), not on boot.
  const document = buildOpenApiDocument(app);
  app
    .getHttpAdapter()
    .get("/openapi.json", (_req, res: Response) => res.json(document));

  mcpStrategy.setHttpAdapter(app.getHttpAdapter());
  app.connectMicroservice({ strategy: mcpStrategy });
  await app.startAllMicroservices();

  const port = process.env.API_PORT ?? 4000;
  // The desktop app sets API_HOST=127.0.0.1: only this computer may reach it,
  // and Windows doesn't ask to open the firewall.
  const host = process.env.API_HOST;
  if (host) await app.listen(port, host);
  else await app.listen(port);
  createLogger("api").info({ port, host }, "API server running");
}

void bootstrap();
