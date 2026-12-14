import { apiGet, apiPost } from "./client.js";

/** Fetches all API endpoints for the admin management table. */
export function fetchAdminApis(signal) {
  return apiGet("/api/v1/admin/manage-api/apis", { signal });
}

/** Fetches recent ApiRequest logs (descending by checkedAt) for a specific endpoint. */
export function fetchAdminApiRequests(
  endpoint,
  { limit = 50, errorsOnly = false } = {},
  signal
) {
  return apiGet("/api/v1/admin/manage-api/apis/requests", {
    params: {
      endpoint,
      limit,
      ...(errorsOnly ? { errorsOnly: "true" } : {}),
    },
    signal,
  });
}

/** Creates a new API endpoint monitor configuration. */
export function createAdminApi(payload, signal) {
  return apiPost(
    "/api/v1/admin/manage-api/apis",
    { action: "CREATE", ...payload },
    { signal }
  );
}

/** Updates an existing API endpoint monitor configuration. */
export function updateAdminApi(id, payload, signal) {
  return apiPost(
    "/api/v1/admin/manage-api/apis",
    { action: "UPDATE", id, ...payload },
    { signal }
  );
}

/** Deletes an API endpoint monitor configuration. */
export function deleteAdminApi(id, signal) {
  return apiPost(
    "/api/v1/admin/manage-api/apis",
    { action: "DELETE", id },
    { signal }
  );
}

/** Fetches maintenance windows (past, active, upcoming) for an API endpoint. */
export function fetchApiMaintenances(endpoint, signal) {
  return apiGet("/api/v1/admin/manage-api/apis/maintenance", {
    params: { endpoint },
    signal,
  });
}

/** Schedules a maintenance window for an API endpoint. */
export function scheduleApiMaintenance(endpoint, payload, signal) {
  return apiPost(
    "/api/v1/admin/manage-api/apis",
    { action: "MAINTENANCE", endpoint, ...payload },
    { signal }
  );
}

/** Updates an existing API endpoint maintenance window. */
export function updateApiMaintenance(id, payload, signal) {
  return apiPost(
    "/api/v1/admin/manage-api/apis",
    { action: "UPDATE_MAINTENANCE", id, ...payload },
    { signal }
  );
}

/** Deletes an API endpoint maintenance window. */
export function deleteApiMaintenance(id, signal) {
  return apiPost(
    "/api/v1/admin/manage-api/apis",
    { action: "DELETE_MAINTENANCE", id },
    { signal }
  );
}
