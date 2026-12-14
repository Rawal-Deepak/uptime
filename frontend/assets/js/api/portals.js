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

/** Fetches maintenance windows (past, active, upcoming) for an HTTP portal. */
export function fetchPortalMaintenances(url, signal) {
  return apiGet("/api/v1/admin/manage-http/portals/maintenance", {
    params: { url },
    signal,
  });
}

/** Schedules a maintenance window for an HTTP portal. */
export function schedulePortalMaintenance(url, payload, signal) {
  return apiPost(
    "/api/v1/admin/manage-http/portals",
    { action: "MAINTENANCE", url, ...payload },
    { signal }
  );
}

/** Updates an existing HTTP portal maintenance window. */
export function updatePortalMaintenance(id, payload, signal) {
  return apiPost(
    "/api/v1/admin/manage-http/portals",
    { action: "UPDATE_MAINTENANCE", id, ...payload },
    { signal }
  );
}

/** Deletes an HTTP portal maintenance window. */
export function deletePortalMaintenance(id, signal) {
  return apiPost(
    "/api/v1/admin/manage-http/portals",
    { action: "DELETE_MAINTENANCE", id },
    { signal }
  );
}
