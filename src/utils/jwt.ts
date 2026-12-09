import jwt from "jsonwebtoken";

export const AUTH_COOKIE_NAME =
  process.env["AUTH_COOKIE_NAME"]?.trim() || "uptime_token";

export interface JwtUserPayload {
  name: string;
  email: string;
}

function getJwtSecret(): string {
  const secret = process.env["JWT_SECRET"]?.trim();
  if (!secret) {
    throw new Error("JWT_SECRET environment variable is required");
  }
  return secret;
}

/** Signs a JWT token containing `name` and `email`. */
export function signJwt(payload: JwtUserPayload): string {
  const expiresIn = process.env["JWT_EXPIRES_IN_SEC"]
    ? Number.parseInt(process.env["JWT_EXPIRES_IN_SEC"], 10)
    : 86_400;

  return jwt.sign({ name: payload.name, email: payload.email }, getJwtSecret(), {
    expiresIn: Number.isInteger(expiresIn) && expiresIn > 0 ? expiresIn : 86_400,
  });
}

/** Verifies a JWT token and returns `{ name, email }` or `null` if invalid/expired. */
export function verifyJwt(token: string): JwtUserPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret());
    if (
      typeof decoded === "object" &&
      decoded !== null &&
      typeof decoded["name"] === "string" &&
      typeof decoded["email"] === "string"
    ) {
      return {
        name: decoded["name"],
        email: decoded["email"],
      };
    }
    return null;
  } catch {
    return null;
  }
}
