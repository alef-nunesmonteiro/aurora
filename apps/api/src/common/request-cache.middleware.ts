import type { NestMiddleware } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";
import { Injectable } from "@nestjs/common";

import { runWithRequestCache } from "@kan/db/requestCache";

// Each request gets its own memory of access lookups; see requestCache.
@Injectable()
export class RequestCacheMiddleware implements NestMiddleware {
  use(_req: Request, _res: Response, next: NextFunction) {
    runWithRequestCache(next);
  }
}
