import { apiGet, apiPost } from "./client.js";

/** Authenticates an admin user and sets the HttpOnly session cookie. */
export function loginAdmin({ email, password }, signal) {
  return apiPost("/api/v1/admin/auth/login", { email, password }, { signal });
}

/** Verifies the current HttpOnly cookie session without using localStorage. */
export function fetchAdminSession(signal) {
  return apiGet("/api/v1/admin/auth/me", { signal });
}

/** Clears the admin HttpOnly session cookie. */
export function logoutAdmin(signal) {
  return apiPost("/api/v1/admin/auth/logout", undefined, { signal });
}
