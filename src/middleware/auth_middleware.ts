import type { NextFunction, Request, Response } from "express";
import {
  AUTH_COOKIE_NAME,
  verifyJwt,
  type JwtUserPayload,
} from "../utils/jwt.ts";
import { send_response } from "../utils/response.ts";
import { HttpStatusCode } from "../utils/status_codes.ts";

export interface AuthenticatedRequest extends Request {
  user?: JwtUserPayload;
}

/** Verifies the `uptime_token` JWT cookie and attaches `req.user`, or returns 401. */
export function requireAdminAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  const token = req.cookies[AUTH_COOKIE_NAME ?? "uptime_token"];
  const user = token ? verifyJwt(token) : null;

  if (!user) {
    send_response(
      HttpStatusCode.UNAUTHORIZED,
      false,
      "Unauthorized.",
      null,
      req,
      res,
    );
    return;
  }

  req.user = user;
  next();
}
