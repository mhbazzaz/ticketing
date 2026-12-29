import { ArgumentsHost, Catch, ExceptionFilter, Logger } from "@nestjs/common";
import { DrizzleQueryError } from "drizzle-orm";
import type { Response } from "express";
import { pgCode } from "./database";

// Drizzle includes bound values in its exception message. Never log the
// original exception, which can contain credentials or message contents.
@Catch(DrizzleQueryError)
export class QueryErrorFilter implements ExceptionFilter {
  catch(error: DrizzleQueryError, host: ArgumentsHost) {
    Logger.error(`Database operation failed (${pgCode(error) ?? "unknown"})`);
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(500)
      .json({ statusCode: 500, message: "Internal server error" });
  }
}
