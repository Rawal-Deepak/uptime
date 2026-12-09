import { Router, type Request, type Response } from "express";
import { prisma } from "../../../database/src/index.ts";
import {
  requireAdminAuth,
  type AuthenticatedRequest,
} from "../../middleware/auth_middleware.ts";
import { AUTH_COOKIE_NAME, signJwt } from "../../utils/jwt.ts";
import { send_response } from "../../utils/response.ts";
import { HttpStatusCode } from "../../utils/status_codes.ts";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export { AUTH_COOKIE_NAME };

export const admin_auth_router = Router();

/** POST /api/v1/admin/auth/login */
admin_auth_router.post("/login", async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const email =
      typeof body["email"] === "string"
        ? body["email"].trim().toLowerCase()
        : "";
    const password =
      typeof body["password"] === "string" ? body["password"] : "";

    if (!email || !password) {
      return send_response(
        HttpStatusCode.BAD_REQUEST,
        false,
        "Email and password are required.",
        null,
        req,
        res,
      );
    }

    if (!EMAIL_PATTERN.test(email)) {
      return send_response(
        HttpStatusCode.BAD_REQUEST,
        false,
        "Please enter a valid email address.",
        null,
        req,
        res,
      );
    }

    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        name: true,
        email: true,
        mobile: true,
        password: true,
      },
    });

    const isPasswordValid = user
      ? await Bun.password.verify(password, user.password)
      : false;

    if (!user || !isPasswordValid) {
      return send_response(
        HttpStatusCode.UNAUTHORIZED,
        false,
        "Invalid email or password.",
        null,
        req,
        res,
      );
    }

    const token = signJwt({
      name: user.name,
      email: user.email,
    });

    const maxAgeSec = Number.parseInt(
      process.env["JWT_EXPIRES_IN_SEC"] || "",
      10,
    );
    const maxAgeMs =
      Number.isInteger(maxAgeSec) && maxAgeSec > 0
        ? maxAgeSec * 1000
        : ONE_DAY_MS;

    res.cookie(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env["NODE_ENV"] === "production" || req.secure,
      path: "/",
      maxAge: maxAgeMs,
    });

    return send_response(
      HttpStatusCode.OK,
      true,
      "Login successful.",
      {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          mobile: user.mobile,
        },
      },
      req,
      res,
    );
  } catch (err) {
    console.error("ADMIN LOGIN: ", err);
    return send_response(
      HttpStatusCode.INTERNAL_SERVER_ERROR,
      false,
      "Internal Server Error!",
      null,
      req,
      res,
    );
  }
});

/** GET /api/v1/admin/auth/me */
admin_auth_router.get(
  "/me",
  requireAdminAuth,
  (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      return send_response(
        HttpStatusCode.UNAUTHORIZED,
        false,
        "Unauthorized.",
        null,
        req,
        res,
      );
    }

    return send_response(
      HttpStatusCode.OK,
      true,
      "Session verified.",
      {
        authenticated: true,
        user: {
          name: req.user.name,
          email: req.user.email,
        },
      },
      req,
      res,
    );
  },
);

/** POST /api/v1/admin/auth/logout */
admin_auth_router.post("/logout", (req: Request, res: Response) => {
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env["NODE_ENV"] === "production" || req.secure,
    path: "/",
  });

  return send_response(
    HttpStatusCode.OK,
    true,
    "Logged out successfully.",
    null,
    req,
    res,
  );
});
