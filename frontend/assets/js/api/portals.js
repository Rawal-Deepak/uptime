import { apiGet, apiPost } from "./client.js";

/** Fetches all HTTP portals for the admin management table. */
export function fetchAdminPortals(signal) {
  return apiGet("/api/v1/admin/manage-http/portals", { signal });
}

/** Creates a new HTTP portal monitor configuration. */
export function createAdminPortal(payload, signal) {
  return apiPost(
    "/api/v1/admin/manage-http/portals",
    { action: "CREATE", ...payload },
    { signal }
  );
}

/** Updates an existing HTTP portal monitor configuration. */
export function updateAdminPortal(id, payload, signal) {
  return apiPost(
    "/api/v1/admin/manage-http/portals",
    { action: "UPDATE", id, ...payload },
    { signal }
  );
}

/** Deletes an HTTP portal monitor configuration. */
export function deleteAdminPortal(id, signal) {
  return apiPost(
    "/api/v1/admin/manage-http/portals",
    { action: "DELETE", id },
    { signal }
  );
}

/** Schedules maintenance for an HTTP portal on a specific ISO date. */
export function schedulePortalMaintenance(url, date, signal) {
  return apiPost(
    "/api/v1/admin/manage-http/portals",
    { action: "MAINTENANCE", url, date },
    { signal }
  );
}
