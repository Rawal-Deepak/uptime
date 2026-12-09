import type { Request, Response } from "express";
import { HttpStatusCode, HttpStatusMessage } from "./status_codes.ts";

function resolve_status_code(
  status: HttpStatusCode,
  message: string,
): HttpStatusCode {
  if (status === HttpStatusCode.OK) return status;
  const lower = message.toLowerCase();
  if (
    lower.includes("unavailable") ||
    lower.includes("timeout") ||
    lower.includes("timed out") ||
    lower.includes("database") ||
    lower.includes("source down")
  ) {
    return HttpStatusCode.SERVICE_UNAVAILABLE;
  }
  if (lower.includes("rate limit") || lower.includes("request limit")) {
    return HttpStatusCode.TOO_MANY_REQUESTS;
  }
  if (lower.includes("authentication failed") || lower.includes("unauthorized")) {
    return HttpStatusCode.UNAUTHORIZED;
  }
  if (lower.includes("not found")) {
    return HttpStatusCode.NOT_FOUND;
  }
  return status;
}

/** Sends a standardized API response envelope matching `scaninfoga-backend`. */
export function send_response<T = unknown>(
  status: HttpStatusCode,
  success: boolean,
  message: string,
  data: T,
  _req: Request,
  res: Response,
): void {
  if (!res || res.headersSent || res.writableEnded) return;

  if (message.toLowerCase().includes("no record")) {
    status = HttpStatusCode.OK;
    success = true;
  } else {
    status = resolve_status_code(status, message);
  }

  const data_to_send = {
    responseStatus: {
      status: success,
      statusCode: status,
      statusMessage: HttpStatusMessage[status],
      message,
    },
    responseData: data ?? null,
  };

  res.locals["response_payload"] = data_to_send;
  res.status(status).json(data_to_send);
}
